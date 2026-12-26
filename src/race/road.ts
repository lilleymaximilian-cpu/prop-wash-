import { BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Mesh, Vector3, type Material, type Texture } from 'three';
import { terrainHeight } from '../world/terrain';
import { BARS_SEEN, carGlints } from '../strike/townCar';
import { matt } from './dusk';
import type { SectionId } from './layout';
import { STRIP, STRIP_M, STRIPS } from './textures';
import type { Track } from './track';

const p = new Vector3();
const c = new Color();
const lin = (hex: number): [number, number, number] => c.setHex(hex).toArray() as [number, number, number];

/** Lamps: light that's worked out once, into the colours of what stands under it. */
export class Lamps {
  private readonly list: { x: number; y: number; z: number; r: number; k: [number, number, number] }[] = [];
  add(x: number, y: number, z: number, r: number, hex: number, power = 1): void {
    const [a, b, d] = lin(hex);
    this.list.push({ x, y, z, r, k: [a * power, b * power, d * power] });
  }
  /** Light falling at a point, added to `out`. */
  at(x: number, y: number, z: number, out: number[]): number[] {
    out[0] = out[1] = out[2] = 0;
    for (const l of this.list) {
      const dx = x - l.x;
      const dz = z - l.z;
      const e = (dx * dx + dz * dz) / (l.r * l.r);
      if (e > 6 || Math.abs(y - l.y) > 26) continue;
      const w = 1 / (1 + e * 1.6) ** 2 - 0.0089;
      out[0] += l.k[0] * w;
      out[1] += l.k[1] * w;
      out[2] += l.k[2] * w;
    }
    return out;
  }
}

/** How each part of the lap is dressed at road level. */
interface Dress {
  /** Tarmac tint. */
  road: number;
  /** Kerbs' two colours, and the run-off strip's. */
  kerb: [number, number];
  verge: number;
  /** What's on the barriers, left and right (corner arrows go on by themselves). */
  walls: [number, number];
}
export const DRESS: Record<SectionId, Dress> = {
  pulse: { road: 0x43434b, kerb: [0xd2202f, 0xf2efe6], verge: 0x1d5b3d, walls: [STRIP.sponsorsA, STRIP.pulse] },
  breath: { road: 0x40414a, kerb: [0xd2202f, 0xf2efe6], verge: 0x9a2430, walls: [STRIP.sponsorsB, STRIP.concrete] },
  artery: { road: 0x47454a, kerb: [0xd2202f, 0xf2efe6], verge: 0x5a5148, walls: [STRIP.steel, STRIP.steel] },
  heart: { road: 0x3c3a43, kerb: [0xd2202f, 0xf2efe6], verge: 0x8f1f2c, walls: [STRIP.sponsorsA, STRIP.pulse] },
  ribs: { road: 0x3f4048, kerb: [0xf2efe6, 0x2a2c33], verge: 0x4b4a44, walls: [STRIP.concrete, STRIP.concrete] },
  bypass: { road: 0x4a4a52, kerb: [0x1f58c8, 0xf2efe6], verge: 0x2c3a55, walls: [STRIP.steel, STRIP.steel] },
  ward: { road: 0x4b4d50, kerb: [0x15a07a, 0xf2efe6], verge: 0x585c5e, walls: [STRIP.concrete, STRIP.hazard] },
  flat: { road: 0x404149, kerb: [0xd2202f, 0xf2efe6], verge: 0x1d5b3d, walls: [STRIP.sponsorsB, STRIP.sponsorsA] },
};

/** One long strip of road or wall, cut into pieces so only what's in view is drawn. */
interface Ribbon {
  pos: number[];
  nor: number[];
  col: number[];
  extra: number[];
  idx: number[];
}
const ribbon = (): Ribbon => ({ pos: [], nor: [], col: [], extra: [], idx: [] });

function mesh(r: Ribbon, m: Material, name: string | null, size: number): Mesh {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(r.pos), 3));
  if (r.nor.length) g.setAttribute('normal', new BufferAttribute(new Float32Array(r.nor), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(r.col), 3));
  if (name) g.setAttribute(name, new BufferAttribute(new Float32Array(r.extra), size));
  g.setIndex(r.idx);
  if (!r.nor.length) g.computeVertexNormals();
  g.computeBoundingSphere();
  const o = new Mesh(g, m);
  o.receiveShadow = true;
  return o;
}

/** Metres of track in each piece. */
const PIECE = 68;
/** Height of the barriers. */
export const WALL = 1.05;

/** Clear air beneath the flyover: metres either side of the crossing. */
export const SPAN = 14.5;

export function onBridge(t: Track, s: number, more = 0): boolean {
  return Math.abs(t.gap(t.above, s)) < SPAN + more;
}

/** Has the road a roof over it here (so the low sun can't shine on it)? */
function roofed(t: Track, s: number): boolean {
  const w = t.wrap(s - t.start('ward'));
  return Math.abs(t.gap(t.under, s)) < 9 || (w > 176 && w < 234);
}

/** Is a corner tight enough here for kerbs, and for arrows on the far wall? + = to the right. */
export function corner(t: Track, s: number): number {
  return t.at(t.bend, s);
}

/** The lake in the hollow by the start straight: its level, and the patch its water covers. */
export const LAKE = { x0: -135, x1: 35, z0: 100, z1: 238, y: -4.45 };

/** The road, its kerbs and barriers, and the land it stands on. */
export function buildRoad(t: Track, lamps: Lamps, line: (s: number) => number, grit: Texture, grass: Texture, sheet: Texture): { group: Group; materials: Material[] } {
  const group = new Group();
  const out = [0, 0, 0];
  const roadMat = matt(
    'road',
    { vertexColors: true, map: grit },
    {
      vertexTop: 'attribute vec4 lane; attribute vec4 paint; varying vec4 vLane; varying vec4 vPaint;',
      vertex: 'vLane = lane; vPaint = paint;',
      top: 'varying vec4 vLane; varying vec4 vPaint;',
      // vLane: d, s, half width, racing line. vPaint: kerb (−1 left, 1 right, 0 none… by size), light from lamps.
      colour: /* glsl */ `
        float d = vLane.x, s = vLane.y, w = vLane.z, e = abs(d);
        vec2 g1 = texture2D(map, vec2(d, s) * 0.21).rg;
        vec3 g2 = texture2D(map, vec2(d * 0.043, s * 0.017)).rgb;
        float crack = texture2D(map, vec2(d * 0.071, s * 0.052)).b;
        float far = clamp(length(vWorldAt - cameraPosition) / 90.0, 0.0, 1.0);
        float px = fwidth(d) * 0.7 + 0.004;
        float ps = fwidth(s) * 0.7 + 0.004;
        vec3 tar = vColor.rgb * (0.70 + 0.62 * mix(g1.r, 0.52, far)) * (0.80 + 0.42 * g2.g);
        // Older and newer squares of tarmac, with sealed edges.
        vec2 cell = vec2(floor((d + 40.0) / 5.3), floor(s / 23.0));
        float pick = fract(sin(dot(cell, vec2(41.3, 289.1))) * 9137.7);
        vec2 in2 = vec2(fract((d + 40.0) / 5.3) * 5.3, fract(s / 23.0) * 23.0);
        float room = step(0.82, pick);
        float box = step(0.5, in2.x) * step(in2.x, 4.6) * step(3.0, in2.y) * step(in2.y, 8.0 + pick * 9.0) * room;
        tar *= 1.0 - 0.20 * box;
        tar *= 1.0 - 0.55 * smoothstep(0.10, 0.55, crack) * (1.0 - far) * smoothstep(0.42, 0.62, g2.g);
        // Rubber where everybody drives, and the marks of those who left it late.
        float o = d - vLane.w;
        float rub = exp(-o * o * 0.42) * 0.42 + (exp(-pow(o - 0.82, 2.0) * 9.0) + exp(-pow(o + 0.82, 2.0) * 9.0)) * 0.24;
        float late = smoothstep(0.55, 0.75, texture2D(map, vec2(0.31, s * 0.009)).g) * (exp(-pow(o - 1.7, 2.0) * 60.0) + exp(-pow(o - 0.1, 2.0) * 60.0)) * 0.42;
        tar *= 1.0 - clamp(rub * (0.72 + 0.4 * g2.g) + late * vPaint.w, 0.0, 0.74);
        // White edge lines, worn.
        float edge = smoothstep(px, -px, abs(e - (w - 0.32)) - 0.085);
        tar = mix(tar, vec3(0.80, 0.79, 0.74) * (0.75 + 0.35 * g1.r), edge * (0.82 - 0.3 * g2.g));
        vec3 base = tar;
        // Kerbs: two colours in blocks, chipped and rubbered.
        float past = e - w;
        float k = d > 0.0 ? vPaint.x : vPaint.y;
        if (past > -0.02) {
          vec3 verge = VERGE_COLOUR * (0.78 + 0.4 * g1.r) * (0.8 + 0.4 * g2.g);
          float block = fract(s / 2.6);
          float m = smoothstep(-ps, ps, block * 2.6 - 1.3) - smoothstep(-ps, ps, block * 2.6 - 2.6 + ps) ;
          vec3 kerb = mix(KERB_A, KERB_B, clamp(m, 0.0, 1.0)) * (0.80 + 0.34 * g1.r) * (1.0 - 0.45 * g2.g * smoothstep(0.75, 0.1, past));
          kerb *= 0.86 + 0.14 * smoothstep(0.0, 0.25, past);
          base = mix(verge, kerb, step(past, 0.98) * smoothstep(0.02, 0.2, k));
          base *= mix(1.0, 0.62, smoothstep(1.05, 1.5, past));
        }
        diffuseColor.rgb = mix(tar, base, smoothstep(-px, px, past + 0.0));
      `,
      lit: /* glsl */ `
        // Headlights: worked out on the road itself, so they lie on every dip and crest.
        vec3 beams = vec3(0.0);
        for (int i = 0; i < 4; i++) {
          vec2 ray2 = vWorldAt.xz - uBeams[i].xy;
          float on = length(uBeams[i].zw);
          vec2 dir2 = uBeams[i].zw / max(on, 0.001);
          float ahead = dot(ray2, dir2);
          float aside = (ray2.x * dir2.y - ray2.y * dir2.x) / (1.3 + max(ahead, 0.0) * 0.17);
          beams += on * exp(-aside * aside) * smoothstep(1.6, 7.0, ahead) * exp(-max(ahead - 5.0, 0.0) * 0.085) * vec3(0.72, 0.82, 1.0);
        }
        // Brake lights: red thrown on the tarmac behind.
        float stops = 0.0;
        for (int i = 0; i < 4; i++) {
          float on = length(uStops[i].zw);
          if (on < 0.01) continue;
          vec2 dir2 = uStops[i].zw / on;
          vec2 ray2 = vWorldAt.xz - uStops[i].xy;
          float back = -dot(ray2, dir2) - 1.9;
          float aside = (ray2.x * dir2.y - ray2.y * dir2.x) / (1.05 + max(back, 0.0) * 0.3);
          stops += on * exp(-aside * aside) * smoothstep(0.0, 0.7, back) * exp(-max(back - 0.7, 0.0) * 0.42);
        }
        gl_FragColor.rgb += diffuseColor.rgb * (vLamp + beams * 1.15 + vec3(3.4, 0.12, 0.08) * stops);
        // The low sun, and the lamps, along the polished bits.
        vec3 look = normalize(vWorldAt - cameraPosition);
        vec3 rf = reflect(look, normalize(mix(vec3(0.0, 1.0, 0.0), vec3((g1.r - 0.5) * 0.45, 1.0, (g2.g - 0.5) * 0.3), 0.35)));
        float sheen = pow(max(dot(rf, uSun), 0.0), 26.0) * (0.35 + 0.9 * rub) * (1.0 - vPaint.z);
        // The light bars under the bridge, long and soft in the tarmac.
        gl_FragColor.rgb += vec3(0.80, 0.88, 1.0) * barsSeen(vWorldAt, reflect(look, vec3(0.0, 1.0, 0.0)), 0.55) * (0.015 + 0.34 * pow(1.0 - max(-look.y, 0.0), 6.0)) * (0.7 + 0.5 * g1.r);
        gl_FragColor.rgb += vec3(1.0, 0.5, 0.24) * sheen * 0.55 + vLamp * pow(1.0 - max(-look.y, 0.0), 6.0) * 0.10;
      `,
    },
  );
  // (Section colours travel as attributes; the lamps' light too.)
  const own = roadMat.onBeforeCompile;
  roadMat.onBeforeCompile = (sh, r) => {
    own.call(roadMat, sh, r);
    Object.assign(sh.uniforms, { uBarsAt: carGlints.uBarsAt, uBarsRun: carGlints.uBarsRun });
    sh.vertexShader = sh.vertexShader
      .replace('attribute vec4 paint;', 'attribute vec4 paint; attribute vec3 lamp; attribute vec3 kerbA; attribute vec3 kerbB; attribute vec3 vergeC; varying vec3 vLamp; varying vec3 vKerbA; varying vec3 vKerbB; varying vec3 vVerge;')
      .replace('vPaint = paint;', 'vPaint = paint; vLamp = lamp; vKerbA = kerbA; vKerbB = kerbB; vVerge = vergeC;');
    sh.fragmentShader = sh.fragmentShader
      .replace('varying vec4 vPaint;', `uniform vec4 uBeams[4]; uniform vec4 uStops[4]; ${BARS_SEEN} varying vec4 vPaint; varying vec3 vLamp; varying vec3 vKerbA; varying vec3 vKerbB; varying vec3 vVerge;`)
      .replaceAll('VERGE_COLOUR', 'vVerge')
      .replaceAll('KERB_A', 'vKerbA')
      .replaceAll('KERB_B', 'vKerbB')
      .replace('#include <map_fragment>', '');
  };
  const wallMat = matt('wall', { vertexColors: true, map: sheet, side: DoubleSide });
  const bankMat = matt(
    'bank',
    { vertexColors: true, map: grass },
    {
      colour: /* glsl */ `
        vec3 far3 = texture2D(map, vWorldAt.xz * 0.031).rgb;
        vec3 near3 = texture2D(map, vWorldAt.xz * 0.23).rgb;
        float away = clamp(length(vWorldAt - cameraPosition) / 140.0, 0.0, 1.0);
        float mown = smoothstep(-0.15, 0.15, sin((vWorldAt.x * 0.55 + vWorldAt.z * 0.83) * 0.55));
        diffuseColor.rgb = vColor.rgb * (0.46 + 0.98 * mix(near3.r, 0.5, away * 0.8) * (0.55 + 0.9 * far3.g)) * (0.93 + 0.14 * mown);
      `,
    },
  );
  const banked = bankMat.onBeforeCompile;
  bankMat.onBeforeCompile = (sh, r) => {
    banked.call(bankMat, sh, r);
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '');
  };
  const concreteMat = matt('retain', { vertexColors: true, map: grit, side: DoubleSide }, {
    colour: /* glsl */ `
      float up = vWorldAt.y;
      vec3 k1 = texture2D(map, vec2((vWorldAt.x + vWorldAt.z) * 0.13, up * 0.13)).rgb;
      vec3 k2 = texture2D(map, vec2((vWorldAt.x + vWorldAt.z) * 0.021, up * 0.03)).rgb;
      float seam = smoothstep(0.05, 0.02, abs(fract((vWorldAt.x + vWorldAt.z) / 4.2) - 0.5) * 4.2 - 0.0);
      diffuseColor.rgb = vColor.rgb * (0.7 + 0.4 * k1.r) * (0.7 + 0.6 * k2.g) * (1.0 - 0.5 * seam);
    `,
  });
  const c0 = concreteMat.onBeforeCompile;
  concreteMat.onBeforeCompile = (sh, r) => {
    c0.call(concreteMat, sh, r);
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '');
  };

  const n = t.n;
  const pieces = Math.round(t.length / PIECE);
  const kerbAt = kerbs(t);
  for (let k = 0; k < pieces; k++) {
    const from = Math.round((k * n) / pieces);
    const to = Math.round(((k + 1) * n) / pieces);
    group.add(deck(from, to));
    group.add(walls(from, to));
    for (const m of banks(from, to)) group.add(m);
  }
  group.add(...land());
  return { group, materials: [roadMat, wallMat, bankMat, concreteMat] };

  function deck(from: number, to: number): Mesh {
    const r = ribbon();
    const lane: number[] = [];
    const paint: number[] = [];
    const lamp: number[] = [];
    const ka: number[] = [];
    const kb: number[] = [];
    const ve: number[] = [];
    const across = [-1.5, -1.0, -0.72, -0.16, 0, 0.17, 0.34, 0.5, 0.66, 0.83, 1, 0.16, 0.72, 1.0, 1.5];
    const m = across.length;
    for (let i = from; i <= to; i++) {
      const s = i * t.step;
      const w = t.at(t.half, s);
      const dress = DRESS[t.section(s).id];
      const tint = lin(dress.road);
      const [a, b] = [lin(dress.kerb[0]), lin(dress.kerb[1])];
      const v = lin(dress.verge);
      const [kr, kl] = [kerbAt.right[i % n]!, kerbAt.left[i % n]!];
      for (let j = 0; j < m; j++) {
        const q = across[j]!;
        const outer = j < 4 ? -1 : j > 10 ? 1 : 0;
        const d = outer ? outer * w + q : (q * 2 - 1) * w;
        t.point(s, d, p);
        const kerb = outer ? Math.min(1, (outer > 0 ? kr : kl) * 3) : 0;
        const up = Math.abs(q) === 0.16 && outer ? 0.03 : Math.abs(q) === 0.72 && outer ? 0.05 : 0;
        r.pos.push(p.x, p.y + up * kerb, p.z);
        const ln = t.at(t.lean, s);
        const l = Math.hypot(1, ln);
        const tz = t.at(t.tz, s);
        const tx = t.at(t.tx, s);
        r.nor.push((tz * ln) / l, 1 / l, (-tx * ln) / l);
        r.col.push(...tint);
        lane.push(d, s, w, line(s));
        paint.push(kr, kl, roofed(t, s) ? 1 : 0, Math.min(1, Math.abs(t.at(t.bend, s + 45)) * 60));
        lamps.at(p.x, p.y, p.z, out);
        lamp.push(out[0]!, out[1]!, out[2]!);
        ka.push(...a);
        kb.push(...b);
        ve.push(...v);
        if (i < to && j < m - 1) {
          const o = (i - from) * m + j;
          r.idx.push(o, o + 1, o + m, o + 1, o + m + 1, o + m);
        }
      }
    }
    const o = mesh(r, roadMat, null, 0);
    const put = (name: string, l: number[], size: number) => o.geometry.setAttribute(name, new BufferAttribute(new Float32Array(l), size));
    put('lane', lane, 4);
    put('paint', paint, 4);
    put('lamp', lamp, 3);
    put('kerbA', ka, 3);
    put('kerbB', kb, 3);
    put('vergeC', ve, 3);
    return o;
  }

  function walls(from: number, to: number): Mesh {
    const r = ribbon();
    // Its shape, from the road up and over: out from the barrier's face, up, and where on the picture (0 top … 1 bottom).
    const shape = [[0.0, -0.05, 1], [0.03, 0.16, 0.84], [0.09, WALL - 0.03, 0.03], [0.13, WALL, 0.0], [0.4, WALL, -1], [0.44, WALL - 0.04, -1], [0.5, -0.35, -1]] as const;
    const m = shape.length;
    for (const side of [-1, 1]) {
      const first = r.pos.length / 3;
      let row = 0;
      let strip = pick((from + 8) * t.step, side);
      for (let i = from; i <= to; i++) {
        // What's on it can change every 17 m: the last points are laid again with the new picture.
        const again = i < to && (i - from) % 17 === 0 && i > from ? pick((i + 8) * t.step, side) : strip;
        if (i !== to && i !== from && again === strip && (i - from) % 2 && Math.abs(t.bend[i % n]!) < 0.02) continue;
        const s = i * t.step;
       for (const pass of again !== strip ? [0, 1] : [0]) {
        if (pass) strip = again;
        const edge = side > 0 ? t.at(t.right, s) : t.at(t.left, s);
        const tx = t.at(t.tx, s);
        const tz = t.at(t.tz, s);
        // Pictures read left to right for whoever drives by.
        const u = ((side < 0 ? s : -s) / STRIP_M) % 1000;
        for (let j = 0; j < m; j++) {
          const [away, up, v] = shape[j]!;
          t.point(s, side * (edge + away), p);
          const base = t.height(s, side * edge);
          r.pos.push(p.x, base + up, p.z);
          const face = j < 3 ? -side : j < 5 ? 0 : side;
          const flat = j === 3 || j === 4 ? 1 : 0.08;
          r.nor.push(-tz * face * (1 - flat), flat, tx * face * (1 - flat));
          lamps.at(p.x, base + 1, p.z, out);
          const k = v < 0 ? 0.55 : j === 0 ? 0.62 : 1;
          r.col.push(k * (0.92 + out[0]! * 0.55), k * (0.92 + out[1]! * 0.55), k * (0.92 + out[2]! * 0.55));
          const st = v < 0 ? STRIP.concrete : strip;
          const vv = v < 0 ? 0.66 : 0.02 + v * 0.95;
          r.extra.push(u, 1 - (st + vv) / STRIPS);
          if (row > 0 && !pass && j < m - 1) {
            const o = first + row * m + j;
            if (side > 0) r.idx.push(o - m, o, o - m + 1, o, o + 1, o - m + 1);
            else r.idx.push(o - m, o - m + 1, o, o, o - m + 1, o + 1);
          }
        }
        row++;
       }
      }
    }
    const o = mesh(r, wallMat, 'uv', 2);
    o.castShadow = true;
    return o;
  }

  /** What's on the barrier here: arrows round the outside of a tight bend, else what this part of the lap wears. */
  function pick(s: number, side: number): number {
    const b = t.at(t.bend, s);
    if (Math.abs(b) > 0.013 && Math.sign(b) === -side) return b > 0 ? STRIP.arrowR : STRIP.arrowL;
    return DRESS[t.section(s).id].walls[side > 0 ? 1 : 0];
  }

  /** From the back of the barriers down to the land: grass banks, or a concrete wall where it's high or there's no room. */
  function banks(from: number, to: number): Mesh[] {
    const grassy = ribbon();
    const hard = ribbon();
    for (const side of [-1, 1]) {
      let was: { hard: boolean; at: number } | null = null;
      for (let i = from; i <= to; i += i + 3 > to && i !== to ? to - i : 3) {
        const s = i * t.step;
        if (onBridge(t, s)) {
          was = null;
          continue;
        }
        const edge = (side > 0 ? t.at(t.right, s) : t.at(t.left, s)) + 0.45;
        const top = t.height(s, side * (edge - 0.45));
        t.point(s, side * (edge + 6), p);
        const drop = top - terrainHeight(p.x, p.z);
        const wall = drop > 3.2 || onBridge(t, s, 30) || nearOther(p.x, p.z, s) < 13;
        const list = wall ? hard : grassy;
        const start = list.pos.length / 3;
        const run = wall ? [0, 0.02, 0.35] : [0, 1.2, 4, 8, 13];
        run.forEach((o, j) => {
          t.point(s, side * (edge + o), p);
          const g = terrainHeight(p.x, p.z);
          const k = o / 13;
          const y = wall ? (j === 0 ? top + 0.2 : j === 1 ? top + 0.1 : Math.min(g, top) - 2.5) : j === run.length - 1 ? g - 0.7 : Math.max(g + 0.06, top - 0.12 - o * 0.42 - k * k * 2);
          list.pos.push(p.x, y, p.z);
          lamps.at(p.x, y, p.z, out);
          const b = wall ? lin(0x8c877e) : ground(p.x, p.z, s);
          const h = wall && j === 2 ? 0.5 : 1;
          list.col.push(b[0] * h * (1 + out[0]! * 0.5), b[1] * h * (1 + out[1]! * 0.5), b[2] * h * (1 + out[2]! * 0.5));
          list.extra.push(0, 0);
          if (was && was.hard === wall && j < run.length - 1) {
            const a = was.at + j;
            const q = start + j;
            if (side > 0) list.idx.push(a, a + 1, q, a + 1, q + 1, q);
            else list.idx.push(a, q, a + 1, a + 1, q, q + 1);
          }
        });
        was = { hard: wall, at: start };
        if (i === to) break;
      }
    }
    const made: Mesh[] = [];
    if (grassy.idx.length) made.push(mesh(grassy, bankMat, 'uv', 2));
    if (hard.idx.length) made.push(mesh(hard, concreteMat, 'uv', 2));
    return made;
  }

  /** How near another stretch of the track comes (m, from its middle). */
  function nearOther(x: number, z: number, s: number): number {
    let best = Infinity;
    for (let i = 0; i < n; i += 4) {
      if (Math.abs(t.gap(s, i * t.step)) < 60) continue;
      best = Math.min(best, Math.hypot(t.x[i]! - x, t.z[i]! - z));
    }
    return best;
  }

  /** The land all round, as near to the real thing as anyone racing can tell, kept clear of the road. */
  function land(): Mesh[] {
    const made: Mesh[] = [];
    const [x0, z0, x1, z1] = [-450, -320, 366, 520];
    // How low the ground has to stay near the road.
    const cell = 24;
    const cols = Math.ceil((x1 - x0) / cell) + 3;
    const bins = new Map<number, number[]>();
    for (let i = 0; i < n; i += 2) {
      const a = Math.floor((t.x[i]! - x0) / cell) + 1;
      const b = Math.floor((t.z[i]! - z0) / cell) + 1;
      const key = b * cols + a;
      const l = bins.get(key);
      if (l) l.push(i);
      else bins.set(key, [i]);
    }
    const height = (x: number, z: number): number => {
      const g = terrainHeight(x, z);
      const a = Math.floor((x - x0) / cell) + 1;
      const b = Math.floor((z - z0) / cell) + 1;
      // (The lake has a bank between it and the start straight.)
      const shore = 212 + 7 * Math.sin(x * 0.055 + 0.6) + 3.5 * Math.sin(x * 0.14) - Math.max(0, -x - 85) * 0.35;
      const bank = x > -140 && x < 40 ? Math.max(0, Math.min(1, (z - shore) / 12)) : 0;
      let y = bank > 0 ? Math.max(g, LAKE.y - 1.5 + 2.4 * bank) : g;
      for (let q = -1; q <= 1; q++) for (let w = -1; w <= 1; w++) {
        for (const i of bins.get((b + q) * cols + a + w) ?? []) {
          const d = Math.hypot(t.x[i]! - x, t.z[i]! - z);
          if (d < t.right[i]! + 7.5) y = Math.min(y, t.y[i]! - Math.abs(t.lean[i]!) * t.right[i]! - 1.1);
        }
      }
      return y;
    };
    const patch = (ax: number, az: number, bx: number, bz: number, step: number, skip?: (x: number, z: number) => boolean, sink = 0) => {
      const r = ribbon();
      const nx = Math.round((bx - ax) / step);
      const nz = Math.round((bz - az) / step);
      for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
        const x = ax + i * step;
        const z = az + j * step;
        const y = step < 10 ? height(x, z) : terrainHeight(x, z) - sink;
        r.pos.push(x, y, z);
        lamps.at(x, y, z, out);
        const b = ground(x, z, -1);
        r.col.push(b[0] * (1 + out[0]! * 0.5), b[1] * (1 + out[1]! * 0.5), b[2] * (1 + out[2]! * 0.5));
        r.extra.push(0, 0);
        if (i < nx && j < nz && !skip?.(x + step / 2, z + step / 2)) {
          const o = j * (nx + 1) + i;
          r.idx.push(o, o + nx + 1, o + 1, o + 1, o + nx + 1, o + nx + 2);
        }
      }
      made.push(mesh(r, bankMat, 'uv', 2));
    };
    const [w, h] = [(x1 - x0) / 4, (z1 - z0) / 4];
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) patch(x0 + i * w, z0 + j * h, x0 + (i + 1) * w, z0 + (j + 1) * h, w / 34);
    const inside = (x: number, z: number) => x > x0 + 6 && x < x1 - 6 && z > z0 + 6 && z < z1 - 6;
    patch(-1500, -1500, 1500, 1500, 50, inside, 0.6);
    return made;
  }

  /** The grass's colour: dry in places, greener round the stands. */
  function ground(x: number, z: number, s: number): [number, number, number] {
    const a = Math.sin(x * 0.021 + Math.sin(z * 0.017) * 1.7) * Math.cos(z * 0.024 - x * 0.007);
    const b = Math.sin(x * 0.11 + z * 0.07) * Math.sin(z * 0.13 - x * 0.05);
    const k = 0.5 + 0.38 * a + 0.12 * b;
    void s;
    return [0.118 + 0.085 * k, 0.165 + 0.02 * k, 0.045 + 0.018 * k];
  }
}

/** How much kerb there is at each point, on each side: inside the bends, and where you run wide on the way out. */
export function kerbs(t: Track): { left: Float32Array; right: Float32Array } {
  const n = t.n;
  const left = new Float32Array(n);
  const right = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const b = t.bend[i]!;
    if (Math.abs(b) < 0.0085) continue;
    const inside = b > 0 ? right : left;
    const outside = b > 0 ? left : right;
    for (let k = -14; k <= 14; k++) inside[(i + k + n) % n] = 1;
    // Out of the bend, on the far side.
    for (let k = 8; k <= 34; k++) if (Math.abs(t.bend[(i + k) % n]!) < 0.0085) outside[(i + k) % n] = 1;
  }
  const soft = (l: Float32Array) => {
    const was = l.slice();
    for (let i = 0; i < n; i++) {
      let v = 0;
      for (let k = -4; k <= 4; k++) v += was[(i + k + n) % n]!;
      l[i] = v / 9;
    }
  };
  soft(left);
  soft(right);
  return { left, right };
}
