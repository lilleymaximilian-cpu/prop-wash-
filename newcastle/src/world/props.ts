import { BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DoubleSide, IcosahedronGeometry, MeshStandardMaterial, SphereGeometry, SRGBColorSpace } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { env, outdoors } from './shading';

/** Paint a geometry one colour; glow marks parts that light up at night (1 white, 2 red, 3 amber, 4 green). */
export function part(g: BufferGeometry, col: number, glow = 0): BufferGeometry {
  let q = g.index ? g.toNonIndexed() : g; const n = q.attributes.position!.count, c = new Color(col), a = new Float32Array(n * 3), e = new Float32Array(n).fill(glow);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  q.setAttribute('color', new BufferAttribute(a, 3)); q.setAttribute('glow', new BufferAttribute(e, 1)); if (q.attributes.uv) q.deleteAttribute('uv');
  if (!q.attributes.normal) q.computeVertexNormals(); return q;
}
export const box = (w: number, h: number, d: number, x: number, y: number, z: number, col: number, glow = 0, ry = 0) => { const g = new BoxGeometry(w, h, d); if (ry) g.rotateY(ry); g.translate(x, y, z); return part(g, col, glow); };
export const cyl = (r0: number, r1: number, h: number, x: number, y: number, z: number, col: number, seg = 10, glow = 0) => { const g = new CylinderGeometry(r1, r0, h, seg); g.translate(x, y + h / 2, z); return part(g, col, glow); };
export const merge = (l: BufferGeometry[]) => mergeGeometries(l, false)!;

/** One material for all the painted props: vertex colours, and parts that glow. */
export function propMaterial(rough = 0.55, metal = 0.1): MeshStandardMaterial {
  const m = outdoors(new MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: metal }));
  const base = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    base.call(m, s, r);
    s.vertexShader = 'attribute float glow; varying float vG;\n' + s.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n vG = glow;');
    s.fragmentShader = 'varying float vG;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', `if (vG > .5) { vec3 gc = vG < 1.5 ? vec3(1., .74, .45) * uNight * 5. : vG < 2.5 ? vec3(1., .03, .02) * (.25 + uNight * 1.6) : vG < 3.5 ? vec3(1., .5, .04) * (.5 + .5 * sin(uTime * 7.)) * 2.4 : vG < 4.5 ? vec3(.05, 1., .5) * 1.6 : vec3(.9, .95, 1.) * (.05 + uNight * 2.4); totalEmissiveRadiance += gc; }`);
  };
  m.customProgramCacheKey = () => 'prop'; return m;
}

function leafTexture(): CanvasTexture {
  const n = 256, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d')!; let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 620; i++) {
    const a = r() * 6.28, d = Math.sqrt(r()) * n * 0.46, x = n / 2 + Math.cos(a) * d, y = n / 2 + Math.sin(a) * d, l = 60 + r() * 75;
    g.fillStyle = `rgb(${l * 0.72 | 0},${l * 1.05 | 0},${l * 0.42 | 0})`; g.save(); g.translate(x, y); g.rotate(r() * 6.28); g.beginPath(); g.ellipse(0, 0, 5 + r() * 6, 2.5 + r() * 3, 0, 0, 7); g.fill(); g.restore();
  }
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; return t;
}

/** A tree: tapering trunk, limbs, and clumps of leaf cards with their light rounded off. */
function tree(kind: number, light: boolean): { wood: BufferGeometry; leaf: BufferGeometry } {
  let s = 11 + kind * 97; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const H = [11, 13, 9, 2.6][kind]!, R = [3.6, 3.2, 3.0, 1.4][kind]!, base = kind === 3 ? 0.2 : H * 0.28, wood: BufferGeometry[] = [];
  wood.push(cyl(H * 0.022 + 0.05, H * 0.012, H * 0.62, 0, -0.2, 0, 0x5b5046, light ? 5 : 8));
  if (!light && kind < 3) for (let i = 0; i < 5; i++) { const g = new CylinderGeometry(0.035, 0.09, H * 0.34, 5); g.translate(0, H * 0.17, 0); g.rotateZ(0.65 + r() * 0.3); g.rotateY(i * 1.256 + r()); g.translate(0, H * (0.3 + 0.05 * i), 0); wood.push(part(g, 0x5b5046)); }
  const n = light ? 9 : 34, pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], cy = base + (H - base) * 0.5, ry = (H - base) * 0.5;
  for (let i = 0; i < n; i++) {
    const a = r() * 6.28, e = Math.asin(r() * 2 - 1), d = 0.45 + r() * 0.45, x = Math.cos(a) * Math.cos(e) * R * d, y = cy + Math.sin(e) * ry * d, z = Math.sin(a) * Math.cos(e) * R * d, q = (light ? 2.3 : 1.35) * (kind === 3 ? 0.55 : 1) * (0.8 + r() * 0.5);
    const yaw = r() * 3.14, tilt = (r() - 0.5) * 1.2, ux = Math.cos(yaw), uz = Math.sin(yaw), vx = -uz * Math.sin(tilt), vy = Math.cos(tilt), vz = ux * Math.sin(tilt);
    for (const [k, v] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]] as const) {
      const X = x + (ux * k + vx * v) * q, Y = y + vy * v * q, Z = z + (uz * k + vz * v) * q; pos.push(X, Y, Z); const l = Math.hypot(X / R, (Y - cy) / ry, Z / R) || 1; nor.push(X / R / l, (Y - cy) / ry / l * 0.8 + 0.35, Z / R / l); uv.push(k * 0.5 + 0.5, v * 0.5 + 0.5);
      const sh = 0.5 + 0.5 * Math.min(1, l) * (0.6 + 0.4 * (Y - base) / (H - base)); col.push(sh, sh, sh);
    }
  }
  const g = new BufferGeometry(); for (const [k, a, m] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', col, 3]] as const) g.setAttribute(k, new BufferAttribute(new Float32Array(a), m));
  return { wood: merge(wood), leaf: g };
}

/** A small hatchback, saloon or van, for parking and traffic: seen a hundred at a time, so kept light. White where the paint goes. */
export function smallCar(kind: number): BufferGeometry {
  const van = kind === 2, L = [3.95, 4.55, 5.1][kind]!, W = [1.74, 1.8, 1.95][kind]!, H = [1.47, 1.44, 2.15][kind]!, h2 = L / 2, out: BufferGeometry[] = [];
  // Side profile (forward is +x): [x, belt height, roof height], built into cross-sections.
  const prof: [number, number, number, number][] = van
    ? [[-h2, 0.45, 1.0, 0.86], [-h2 + 0.05, 0.3, 1.1, 0.97], [h2 - 1.6, 0.27, 1.12, 1], [h2 - 0.75, 0.27, 1.08, 1], [h2 - 0.15, 0.3, 0.86, 0.95], [h2, 0.42, 0.66, 0.84]]
    : [[-h2, 0.45, 0.82, 0.84], [-h2 + 0.12, 0.28, 0.98, 0.94], [-h2 + 0.75, 0.22, 0.98, 1], [0, 0.21, 0.95, 1], [h2 - 1.05, 0.22, 0.92, 1], [h2 - 0.2, 0.26, 0.74, 0.93], [h2, 0.4, 0.62, 0.8]];
  const ring = (p: [number, number, number, number]) => { const w = (W / 2) * p[3]; return [[p[0], p[1], w * 0.94], [p[0], (p[1] + p[2]) / 2, w], [p[0], p[2] - 0.05, w * 0.97], [p[0], p[2], w * 0.86], [p[0], p[2] + 0.02, 0]] as number[][]; };
  const tri: number[] = [], q = (a: number[], b: number[], c: number[], d: number[]) => tri.push(...a, ...b, ...c, ...a, ...c, ...d), mz = (a: number[]) => [a[0]!, a[1]!, -a[2]!], R = prof.map(ring);
  for (let i = 0; i + 1 < R.length; i++) for (let k = 0; k < 4; k++) { q(R[i]![k]!, R[i + 1]![k]!, R[i + 1]![k + 1]!, R[i]![k + 1]!); q(mz(R[i]![k + 1]!), mz(R[i + 1]![k + 1]!), mz(R[i + 1]![k]!), mz(R[i]![k]!)); }
  for (const [r, f] of [[R[0]!, 0], [R[R.length - 1]!, 1]] as const) for (let k = 0; k < 4; k++) { const a = r[k]!, b = r[k + 1]!; if (f) q(mz(a), a, b, mz(b)); else q(a, mz(a), mz(b), b); }
  let g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(tri), 3)); g.computeVertexNormals(); 
  // Facing check: turn it inside out if needed.
  { const p = g.attributes.position!, nn = g.attributes.normal!; let dot = 0; for (let i = 0; i < p.count; i += 3) dot += nn.getZ(i) * p.getZ(i); if (dot < 0) { const a = p.array as Float32Array; for (let i = 0; i < a.length; i += 9) for (let k = 0; k < 3; k++) { const t = a[i + 3 + k]!; a[i + 3 + k] = a[i + 6 + k]!; a[i + 6 + k] = t; } g.computeVertexNormals(); } }
  out.push(part(g, 0xffffff));
  // Cabin: glass sides and a painted roof.
  const cab = (x0: number, x1: number, x2: number, x3: number, y0: number, y1: number) => {
    const wb = W * 0.43, wt = W * 0.355, t: number[] = [], P = (x: number, y: number, z: number) => [x, y, z];
    const f = (a: number[], b: number[], c: number[], d: number[]) => t.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (const s of [1, -1]) { const a = P(x0, y0, wb * s), b = P(x3, y0, wb * s), c = P(x2, y1, wt * s), d = P(x1, y1, wt * s); if (s > 0) f(a, b, c, d); else f(d, c, b, a); }
    f(P(x3, y0, wb), P(x3, y0, -wb), P(x2, y1, -wt), P(x2, y1, wt)); f(P(x0, y0, -wb), P(x0, y0, wb), P(x1, y1, wt), P(x1, y1, -wt));
    const gg = new BufferGeometry(); gg.setAttribute('position', new BufferAttribute(new Float32Array(t), 3)); gg.computeVertexNormals(); out.push(part(gg, 0x10161a)); out.push(box(x2 - x1 + 0.06, 0.05, wt * 2 + 0.04, (x1 + x2) / 2, y1 + 0.01, 0, 0xffffff));
    for (const x of [x0 + (x1 - x0) * 0.5, (x1 + x2) / 2]) if (!van) out.push(box(0.05, (y1 - y0) * 0.95, wt * 2 + 0.16, x, (y0 + y1) / 2, 0, 0x15191c));
  };
  if (van) { out.push(box(L * 0.62, H - 1.05, W * 0.93, -L * 0.17, (H + 1.05) / 2, 0, 0xffffff)); cab(h2 - 2.0, h2 - 1.95, h2 - 1.55, h2 - 0.8, 1.05, H - 0.15); }
  else cab(-h2 + (kind ? 0.75 : 0.22), -h2 + (kind ? 1.35 : 0.55), h2 - 1.95, h2 - 1.15, 0.93, H);
  for (const x of [h2 - 0.82, -h2 + 0.78]) for (const s of [1, -1]) { const c = new CylinderGeometry(0.32, 0.32, 0.22, 14); c.rotateX(Math.PI / 2); c.translate(x, 0.32, s * (W / 2 - 0.1)); out.push(part(c, 0x141414)); const k = new CylinderGeometry(0.2, 0.2, 0.23, 10); k.rotateX(Math.PI / 2); k.translate(x, 0.32, s * (W / 2 - 0.095)); out.push(part(k, 0x9a9da0)); }
  for (const s of [1, -1]) { out.push(box(0.07, 0.13, 0.34, h2 - 0.10, van ? 0.72 : 0.64, s * (W / 2 - 0.3), 0xe8eef2)); out.push(box(0.06, 0.15, 0.26, -h2 + 0.04, van ? 0.9 : 0.80, s * (W / 2 - 0.26), 0x8c1014)); out.push(box(0.16, 0.12, 0.2, h2 - 1.45, 0.98, s * (W / 2 + 0.06), 0x202325)); }
  out.push(box(0.03, 0.11, 0.5, h2 + 0.005, 0.46, 0, 0xf4f4ee), box(0.03, 0.11, 0.5, -h2 - 0.005, 0.55, 0, 0xf0c81e), box(0.05, 0.12, W * 0.55, h2 - 0.01, 0.58, 0, 0x111315));
  return merge(out);
}
export const PAINTS = [0xf2f2f0, 0x16181a, 0x8b9094, 0x3d4247, 0x1d3a63, 0x7c1518, 0xb9bcbd, 0x26425c, 0x5d6b62, 0xc9c5b8, 0x2a2d31, 0x9b2a20];

function signTexture(): CanvasTexture {
  const c = document.createElement('canvas'); c.width = 768; c.height = 128; const g = c.getContext('2d')!; const at = (i: number, f: () => void) => { g.save(); g.translate(i * 128 + 64, 64); f(); g.restore(); }, disc = (r: number, col: string) => { g.fillStyle = col; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); };
  at(0, () => { g.fillStyle = '#c8102e'; g.beginPath(); g.moveTo(-60, -52); g.lineTo(60, -52); g.lineTo(0, 54); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(-40, -40); g.lineTo(40, -40); g.lineTo(0, 32); g.fill(); g.fillStyle = '#111'; g.font = 'bold 15px Arial'; g.textAlign = 'center'; g.fillText('GIVE', 0, -20); g.fillText('WAY', 0, -3); });
  at(1, () => { disc(60, '#fff'); disc(57, '#c8102e'); g.fillStyle = '#fff'; g.fillRect(-42, -11, 84, 22); });
  ['20', '30', '40', '50'].forEach((t, i) => at(i + 2, () => { disc(60, '#c8102e'); disc(45, '#fff'); g.fillStyle = '#111'; g.font = 'bold 58px Arial'; g.textAlign = 'center'; g.fillText(t, 0, 21); }));
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; return t;
}

export interface Kind { geo: (v: number) => BufferGeometry; mat: MeshStandardMaterial; variants: number; pick?: (v: number) => number; far: number; tint?: (v: number) => Color; solid?: [number, number, number] | 'post'; shadow?: boolean; extra?: { geo: (v: number) => BufferGeometry; mat: MeshStandardMaterial } }

/** What each kind of street furniture looks like, how far off it's drawn, and what you can crash into. */
export function kinds(): Record<string, Kind> {
  const pm = propMaterial(), iron = 0x1f2224, steel = 0x8d9396;
  const lamps = [ // modern column, heritage lantern, motorway mast; the arm reaches along +x
    merge([cyl(0.085, 0.05, 8, 0, 0, 0, steel), cyl(0.12, 0.12, 1.1, 0, 0, 0, steel), box(1.5, 0.06, 0.07, 0.7, 8.0, 0, steel), box(0.7, 0.07, 0.26, 1.45, 8.0, 0, 0x74797c), box(0.5, 0.03, 0.2, 1.45, 7.95, 0, 0xfff3e0, 1)]),
    merge([cyl(0.19, 0.15, 0.5, 0, 0, 0, iron), cyl(0.09, 0.055, 4.4, 0, 0.4, 0, iron), cyl(0.12, 0.12, 0.08, 0, 2.6, 0, iron), box(0.9, 0.05, 0.05, 0, 4.35, 0, iron), cyl(0.1, 0.17, 0.08, 0, 4.75, 0, iron), cyl(0.13, 0.2, 0.42, 0, 4.83, 0, 0xffe9c4, 6, 1), cyl(0.25, 0.04, 0.26, 0, 5.25, 0, iron, 6), cyl(0.03, 0.01, 0.2, 0, 5.5, 0, iron, 6)]),
    merge([cyl(0.13, 0.07, 11, 0, 0, 0, steel), box(2.2, 0.08, 0.09, 1.0, 11, 0, steel), box(0.9, 0.09, 0.3, 2.2, 11, 0, 0x74797c), box(0.65, 0.03, 0.24, 2.2, 10.94, 0, 0xfff3e0, 1)])];
  const signal = merge([cyl(0.055, 0.055, 3.3, 0, 0, 0, 0x54595c), box(0.2, 0.95, 0.3, 0.08, 2.75, 0, 0x121314), box(0.03, 1.15, 0.5, 0.0, 2.75, 0, 0x0c0d0e)]);
  const lens = (y: number, c: number, gl: number) => { const g = new CylinderGeometry(0.095, 0.095, 0.05, 12); g.rotateZ(Math.PI / 2); g.translate(0.2, y, 0); return part(g, c, gl); };
  const sign = merge([cyl(0.035, 0.035, 2.75, 0, 0, 0, steel, 8)]);
  const T = [0, 1, 2, 3].map((k) => tree(k, false)), lt = leafTexture();
  const leaf = outdoors(new MeshStandardMaterial({ map: lt, alphaTest: 0.42, side: DoubleSide, vertexColors: true, roughness: 0.85 }), 0.3);
  const cars = [0, 1, 2].map(smallCar), carMat = propMaterial(0.28, 0.25), sm = outdoors(new MeshStandardMaterial({ map: signTexture(), alphaTest: 0.5, side: DoubleSide, roughness: 0.5 }), 0.3);
  { const b1 = sm.onBeforeCompile; sm.onBeforeCompile = (s, r) => { b1.call(sm, s, r); s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n if (!gl_FrontFacing) diffuseColor.rgb = vec3(.32, .34, .35);'); }; sm.customProgramCacheKey = () => 'plate'; }      // plain grey from behind
  const shelter = merge([box(1.3, 0.08, 3.6, 0, 2.45, 0, 0x33383b), ...[-1.7, 0, 1.7].map((z) => box(0.07, 2.45, 0.07, -0.55, 1.22, z, 0x33383b)), box(0.03, 1.75, 3.4, -0.56, 1.3, 0, 0x5f7478), box(1.0, 1.75, 0.03, -0.05, 1.3, -1.72, 0x5f7478), box(0.3, 0.05, 2.4, -0.35, 0.55, 0.2, 0x8a6a45), box(0.1, 1.75, 1.1, 0.42, 1.3, 1.72, 0xdfe6ea, 5, Math.PI / 2)]);
  const plate = (v: number) => { const g = new BufferGeometry(), r = 0.32, a = v / 6, b = (v + 1) / 6; g.setAttribute('position', new BufferAttribute(new Float32Array([0.05, 2.1, r, 0.05, 2.1, -r, 0.05, 2.74, -r, 0.05, 2.1, r, 0.05, 2.74, -r, 0.05, 2.74, r]), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array([a, 0, b, 0, b, 1, a, 0, b, 1, a, 1]), 2)); g.computeVertexNormals(); return g; };
  void IcosahedronGeometry;
  return {
    lamp: { geo: (v) => lamps[v]!, mat: pm, variants: 3, pick: (v) => v | 0, far: 520, solid: 'post', shadow: true },
    signal: { geo: (v) => merge([signal, lens(3.03, v === 0 ? 0xff2a18 : 0x2a0a08, v === 0 ? 2 : 0), lens(2.75, 0x2a1a06, 0), lens(2.47, v === 1 ? 0x22ff88 : 0x06200f, v === 1 ? 4 : 0)]), mat: pm, variants: 2, pick: (v) => v | 0, far: 300, solid: 'post' },
    sign: { geo: () => sign, mat: pm, variants: 6, pick: (v) => v | 0, far: 190, solid: 'post', extra: { geo: plate, mat: sm } },
    belisha: { geo: () => { const l: BufferGeometry[] = []; for (let i = 0; i < 7; i++) l.push(cyl(0.045, 0.045, 0.35, 0, i * 0.35, 0, i % 2 ? 0xf2f2f2 : 0x141414)); const s = new SphereGeometry(0.17, 12, 8); s.translate(0, 2.6, 0); l.push(part(s, 0xff9a1a, 3)); return merge(l); }, mat: pm, variants: 1, far: 260, solid: 'post' },
    bench: { geo: () => merge([box(0.45, 0.05, 1.7, 0, 0.45, 0, 0x7a5a3a), box(0.05, 0.4, 1.7, -0.24, 0.72, 0, 0x7a5a3a), ...[-0.65, 0.65].map((z) => box(0.45, 0.45, 0.06, 0, 0.22, z, iron))]), mat: pm, variants: 1, far: 130 },
    bin: { geo: () => merge([cyl(0.26, 0.26, 0.95, 0, 0, 0, iron, 12), cyl(0.28, 0.2, 0.14, 0, 0.95, 0, 0x33383a, 12)]), mat: pm, variants: 1, far: 130 },
    postbox: { geo: () => merge([cyl(0.25, 0.25, 0.18, 0, 0, 0, 0x111111, 16), cyl(0.225, 0.225, 1.3, 0, 0.16, 0, 0xb5121b, 16), cyl(0.26, 0.1, 0.16, 0, 1.46, 0, 0xb5121b, 16), box(0.03, 0.04, 0.22, 0.225, 1.28, 0, 0x111111)]), mat: pm, variants: 1, far: 160, solid: 'post' },
    bollard: { geo: () => merge([cyl(0.085, 0.07, 0.95, 0, 0, 0, iron, 10), cyl(0.09, 0.05, 0.1, 0, 0.95, 0, iron, 10), cyl(0.078, 0.078, 0.06, 0, 0.78, 0, 0xe9e9e4, 10)]), mat: pm, variants: 1, far: 140, solid: 'post' },
    meter: { geo: () => merge([box(0.3, 1.45, 0.4, 0, 0.72, 0, 0x2c3b4a), box(0.32, 0.25, 0.3, 0.01, 1.25, 0, 0xc8d2d8)]), mat: pm, variants: 1, far: 110 },
    cyclestand: { geo: () => merge([-0.8, 0, 0.8].flatMap((z) => [cyl(0.03, 0.03, 0.8, -0.35, 0, z, steel, 6), cyl(0.03, 0.03, 0.8, 0.35, 0, z, steel, 6), box(0.76, 0.06, 0.06, 0, 0.8, z, steel)])), mat: pm, variants: 1, far: 110 },
    board: { geo: () => merge([box(0.12, 2.0, 0.75, 0, 1.0, 0, 0x2e3a44), box(0.13, 1.1, 0.62, 0, 1.25, 0, 0xc9d3d6, 5)]), mat: pm, variants: 1, far: 140 },
    busflag: { geo: () => merge([cyl(0.04, 0.04, 2.8, 0, 0, 0, steel, 8), box(0.04, 0.5, 0.42, 0, 2.5, 0.22, 0xd8202a), box(0.045, 0.18, 0.3, 0, 2.58, 0.22, 0xffffff), box(0.05, 0.5, 0.3, 0, 1.4, 0, 0xe8ecee)]), mat: pm, variants: 1, far: 180, solid: 'post' },
    shelter: { geo: () => shelter, mat: pm, variants: 1, far: 240, solid: [1.2, 2.4, 3.6], shadow: true },
    tree: { geo: (v) => T[v]!.wood, mat: pm, variants: 4, pick: (v) => v | 0, far: 620, solid: 'post', shadow: true, extra: { geo: (v) => T[v]!.leaf, mat: leaf } },
    car: { geo: (v) => cars[v]!, mat: carMat, variants: 3, pick: (v) => (v % 10 < 5 ? 0 : v % 10 < 9 ? 1 : 2), far: 330, tint: (v) => new Color(PAINTS[Math.floor(v / 10) % PAINTS.length]!), solid: [4.4, 1.45, 1.78], shadow: true },
  };
}
export { env };
