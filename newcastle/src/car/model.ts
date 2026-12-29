import { BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, Color, CylinderGeometry, DoubleSide, ExtrudeGeometry, Group, LatheGeometry, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Object3D, Shape, SphereGeometry, SpotLight, SRGBColorSpace, TorusGeometry, TubeGeometry, Vector2, Vector3, type Material } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { SPEC as S } from './spec';
import type { Vehicle } from './vehicle';

/**
 * An original model with the proportions of a 992 GT3 RS (4,572 × 1,900 × 1,322 mm, 2,457 mm wheelbase).
 * x forward from the centre of mass, y up from the road, z right. No Porsche artwork or badges are used.
 */
const FX = S.front, RX = -S.rear;
type Row = number[];
// Each row: x, sill z, sill y, widest z, widest y, shoulder z, shoulder y, deck z, deck y, centre y, underside y
const BODY: Row[] = [
  [2.455, 0.52, 0.20, 0.60, 0.34, 0.52, 0.47, 0.30, 0.500, 0.505, 0.15],
  [2.40, 0.72, 0.17, 0.79, 0.34, 0.70, 0.52, 0.42, 0.555, 0.550, 0.12],
  [2.28, 0.82, 0.14, 0.885, 0.36, 0.80, 0.605, 0.48, 0.615, 0.600, 0.11],
  [2.08, 0.87, 0.13, 0.935, 0.40, 0.845, 0.715, 0.50, 0.675, 0.650, 0.11],
  [1.85, 0.89, 0.13, 0.955, 0.46, 0.855, 0.805, 0.50, 0.725, 0.695, 0.11],
  [1.55, 0.89, 0.13, 0.960, 0.50, 0.850, 0.855, 0.50, 0.775, 0.745, 0.11],
  [1.25, 0.88, 0.13, 0.950, 0.50, 0.835, 0.860, 0.52, 0.815, 0.795, 0.11],
  [0.95, 0.86, 0.13, 0.915, 0.50, 0.815, 0.850, 0.60, 0.865, 0.870, 0.11],
  [0.60, 0.85, 0.13, 0.890, 0.48, 0.810, 0.850, 0.60, 0.890, 0.900, 0.11],
  [0.10, 0.85, 0.13, 0.888, 0.48, 0.815, 0.862, 0.60, 0.900, 0.910, 0.11],
  [-0.30, 0.87, 0.13, 0.905, 0.50, 0.830, 0.885, 0.60, 0.915, 0.920, 0.11],
  [-0.60, 0.90, 0.13, 0.940, 0.52, 0.850, 0.915, 0.60, 0.930, 0.930, 0.11],
  [-0.96, 0.91, 0.14, 0.965, 0.54, 0.860, 0.940, 0.58, 0.945, 0.945, 0.12],
  [-1.35, 0.90, 0.17, 0.960, 0.56, 0.850, 0.935, 0.55, 0.955, 0.955, 0.15],
  [-1.70, 0.87, 0.24, 0.930, 0.58, 0.815, 0.900, 0.52, 0.935, 0.935, 0.22],
  [-1.95, 0.82, 0.32, 0.880, 0.60, 0.775, 0.850, 0.50, 0.885, 0.885, 0.30],
  [-2.06, 0.76, 0.38, 0.820, 0.60, 0.730, 0.800, 0.48, 0.830, 0.830, 0.36],
  [-2.11, 0.66, 0.44, 0.720, 0.60, 0.660, 0.750, 0.46, 0.775, 0.775, 0.42]];
// Each row: x, belt z, belt y, top z, top y, centre y
const CABIN: Row[] = [
  [1.02, 0.60, 0.845, 0.40, 0.850, 0.862], [0.86, 0.70, 0.850, 0.52, 0.925, 0.955], [0.62, 0.74, 0.855, 0.555, 1.055, 1.090], [0.40, 0.755, 0.860, 0.565, 1.165, 1.200], [0.18, 0.765, 0.865, 0.565, 1.235, 1.275],
  [-0.05, 0.770, 0.870, 0.560, 1.262, 1.308], [-0.30, 0.770, 0.880, 0.555, 1.258, 1.308], [-0.55, 0.765, 0.892, 0.545, 1.225, 1.280], [-0.85, 0.745, 0.905, 0.525, 1.155, 1.212], [-1.15, 0.705, 0.925, 0.495, 1.070, 1.125], [-1.45, 0.640, 0.935, 0.460, 0.992, 1.030], [-1.70, 0.560, 0.925, 0.420, 0.945, 0.955]];

const cr = (a: number, b: number, c: number, d: number, t: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
/** A smooth skin through the rows, mirrored side to side. */
function loft(rows: Row[], ring: (r: Row) => [number, number][], nu: number, nv: number, sharp = 0): BufferGeometry {
  const at = (u: number): Row => { const f = Math.min(rows.length - 1.0001, u * (rows.length - 1)), i = Math.floor(f), t = f - i, g = (k: number) => rows[Math.max(0, Math.min(rows.length - 1, k))]!; return rows[0]!.map((_, k) => cr(g(i - 1)[k]!, g(i)[k]!, g(i + 1)[k]!, g(i + 2)[k]!, t)); };
  const pos: number[] = [], idx: number[] = [], m = nv * 2 + 1;
  for (let i = 0; i <= nu; i++) { const r = at(i / nu), p = ring(r), h: [number, number][] = [];
    for (let j = 0; j <= nv; j++) { const f = Math.min(p.length - 1.0001, j / nv * (p.length - 1)), k = Math.floor(f), t = f - k, g = (q: number) => p[Math.max(0, Math.min(p.length - 1, q))]!; const s = sharp ? t : t; const lin = (a: number) => g(k)[a]! + (g(k + 1)[a]! - g(k)[a]!) * s; h.push([cr(g(k - 1)[0], g(k)[0], g(k + 1)[0], g(k + 2)[0], t) * (1 - sharp) + lin(0) * sharp, cr(g(k - 1)[1], g(k)[1], g(k + 1)[1], g(k + 2)[1], t) * (1 - sharp) + lin(1) * sharp]); }
    for (let j = 0; j <= nv; j++) pos.push(r[0]!, h[j]![1], h[j]![0]); for (let j = nv - 1; j >= 0; j--) pos.push(r[0]!, h[j]![1], -h[j]![0]); }
  for (let i = 0; i < nu; i++) for (let j = 0; j < m - 1; j++) { const a = i * m + j, b = a + m; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  // Close both ends.
  for (const [i, f] of [[0, 1], [nu, 0]] as const) { const c = pos.length / 3; let y = 0; for (let j = 0; j < m; j++) y += pos[(i * m + j) * 3 + 1]!; pos.push(pos[i * m * 3]!, y / m, 0); for (let j = 0; j < m; j++) { const a = i * m + j, b = i * m + ((j + 1) % m); f ? idx.push(c, b, a) : idx.push(c, a, b); } }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

/** Glass, shut lines, vents and stripes, drawn flat and projected: one sheet from the side, one from above. R glass, G black trim, B shut line. */
function sheets(): { side: CanvasTexture; top: CanvasTexture; decal: CanvasTexture } {
  const mk = () => { const c = document.createElement('canvas'); c.width = 2048; c.height = 1024; const g = c.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, 2048, 1024); g.globalCompositeOperation = 'lighter'; g.lineJoin = 'round'; g.lineCap = 'round'; return { c, g }; };
  const K = 2048 / 4.8, sx = (x: number) => (x + 2.3) * K, sy = (y: number) => 1024 - y * 1024 / 1.6, ty = (z: number) => 512 + z * K;
  const path = (g: CanvasRenderingContext2D, p: number[][], close = true, f = sy) => { g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(sx(x!), f(y!)) : g.moveTo(sx(x!), f(y!)))); if (close) g.closePath(); };
  const curve = (g: CanvasRenderingContext2D, p: number[][], close: boolean, f = sy) => { const c = new CatmullRomCurve3(p.map(([x, y]) => new Vector3(x, y, 0)), close, 'catmullrom', 0.4).getPoints(60); path(g, c.map((v) => [v.x, v.y]), close, f); };
  const side = mk(), top = mk(), dec = document.createElement('canvas'); dec.width = 2048; dec.height = 1024; const d = dec.getContext('2d')!; 
  // side windows
  side.g.fillStyle = '#f00'; path(side.g, [[0.80, 0.900], [0.62, 1.015], [0.40, 1.135], [0.18, 1.205], [-0.05, 1.232], [-0.30, 1.228], [-0.52, 1.195], [-0.55, 0.930], [0.2, 0.905]]); side.g.fill();
  path(side.g, [[-0.60, 0.935], [-0.585, 1.185], [-0.80, 1.120], [-1.06, 1.015], [-1.13, 0.965], [-0.95, 0.945]]); side.g.fill();
  side.g.strokeStyle = '#0f0'; side.g.lineWidth = 9; path(side.g, [[0.86, 0.888], [0.2, 0.893], [-0.55, 0.918], [-0.95, 0.932], [-1.17, 0.955]], false); side.g.stroke();
  // door, wings, sill
  side.g.strokeStyle = '#00f'; side.g.lineWidth = 4; curve(side.g, [[0.86, 0.885], [0.90, 0.62], [0.86, 0.30], [0.62, 0.22], [-0.30, 0.22], [-0.48, 0.34], [-0.60, 0.62], [-0.60, 0.91]], false); side.g.stroke();
  path(side.g, [[2.13, 0.66], [2.13, 0.25]], false); side.g.stroke(); path(side.g, [[-1.62, 0.30], [-1.70, 0.62], [-1.70, 0.86]], false); side.g.stroke();
  side.g.fillStyle = '#0f0'; path(side.g, [[1.08, 0.12], [-0.52, 0.12], [-0.52, 0.195], [1.08, 0.18]]); side.g.fill();                                        // carbon sill
  path(side.g, [[1.06, 0.80], [0.98, 0.70], [0.95, 0.45], [0.99, 0.28], [1.03, 0.45], [1.05, 0.65]]); side.g.fill();                                        // outlet behind the front wheel
  path(side.g, [[-0.42, 0.80], [-0.57, 0.86], [-0.63, 0.80], [-0.60, 0.60], [-0.53, 0.52], [-0.50, 0.66]]); side.g.fill();                                  // intake ahead of the rear
  path(side.g, [[0.30, 0.74], [0.10, 0.745], [0.10, 0.715], [0.30, 0.71]]); side.g.strokeStyle = '#00f'; side.g.stroke();                                  // door handle
  path(side.g, [[2.6, 0.13], [2.6, 0.30], [2.30, 0.33], [2.18, 0.24], [2.12, 0.13]]); side.g.fill(); path(side.g, [[-1.75, 0.2], [-1.78, 0.42], [-2.2, 0.52], [-2.2, 0.2]]); side.g.fill();
  // from above: windscreen, rear lid, roof skin, bonnet
  top.g.fillStyle = '#f00'; curve(top.g, [[0.92, 0], [0.88, 0.40], [0.80, 0.60], [0.70, 0.66], [0.42, 0.565], [0.20, 0.515], [0.24, 0.25], [0.255, 0], [0.24, -0.25], [0.20, -0.515], [0.42, -0.565], [0.70, -0.66], [0.80, -0.60], [0.88, -0.40]], true, ty); top.g.fill();
  path(top.g, [[-0.60, 0.44], [-0.60, -0.44], [-1.05, -0.40], [-1.05, 0.40]], true, ty); top.g.fill();
  top.g.fillStyle = '#0f0'; path(top.g, [[0.18, 0.40], [0.18, -0.40], [-0.56, -0.40], [-0.56, 0.40]], true, ty); top.g.fill();                              // carbon roof
  for (const s of [1, -1]) { curve(top.g, [[1.78, 0.10 * s], [1.80, 0.34 * s], [1.62, 0.43 * s], [1.30, 0.44 * s], [1.36, 0.20 * s], [1.52, 0.09 * s]], true, ty); top.g.fill(); for (let i = 0; i < 6; i++) { path(top.g, [[1.76 - i * 0.075, 0.60 * s], [1.72 - i * 0.075, 0.60 * s], [1.72 - i * 0.075, 0.82 * s], [1.76 - i * 0.075, 0.82 * s]], true, ty); top.g.fill(); } }
  for (let i = 0; i < 7; i++) { path(top.g, [[-1.12 - i * 0.075, 0.40], [-1.16 - i * 0.075, 0.40], [-1.16 - i * 0.075, -0.40], [-1.12 - i * 0.075, -0.40]], true, ty); top.g.fill(); }
  top.g.strokeStyle = '#00f'; top.g.lineWidth = 4; curve(top.g, [[0.98, 0.70], [1.5, 0.60], [2.0, 0.52], [2.24, 0.36], [2.29, 0], [2.24, -0.36], [2.0, -0.52], [1.5, -0.60], [0.98, -0.70]], false, ty); top.g.stroke(); path(top.g, [[-1.08, 0.60], [-1.78, 0.56], [-1.78, -0.56], [-1.08, -0.60]], true, ty); top.g.stroke();
  // lettering along the doors: plain type, reads forwards on both sides (the right side is flipped when it's looked up)
  d.clearRect(0, 0, 2048, 1024); d.fillStyle = '#fff'; d.font = 'italic 900 78px Arial, sans-serif'; d.textAlign = 'center'; d.fillText('GT3 RS', sx(0.12), sy(0.245));
  const t = (c: HTMLCanvasElement, srgb = false) => { const x = new CanvasTexture(c); if (srgb) x.colorSpace = SRGBColorSpace; x.anisotropy = 8; return x; };
  return { side: t(side.c), top: t(top.c), decal: t(dec) };
}

function paint(color: number, tex: ReturnType<typeof sheets>, cockpit: { value: number }, accent: number): MeshPhysicalMaterial {
  const m = new MeshPhysicalMaterial({ color, roughness: 0.32, metalness: 0.0, clearcoat: 1, clearcoatRoughness: 0.03, side: DoubleSide });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uSide: { value: tex.side }, uTop: { value: tex.top }, uDec: { value: tex.decal }, uIn: cockpit, uAcc: { value: new Color(accent) } });
    s.vertexShader = 'varying vec3 vP, vN0;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vP = position; vN0 = normal;');
    s.fragmentShader = `varying vec3 vP, vN0; uniform sampler2D uSide, uTop, uDec; uniform float uIn; uniform vec3 uAcc; vec3 mk; float glassy;\n` + s.fragmentShader
      .replace('#include <map_fragment>', `
        float az = abs(vP.z);
        if (az > .58 && (length(vP.xy - vec2(${FX}, .345)) < .392 || length(vP.xy - vec2(${RX}, .358)) < .402)) discard;
        vec3 n0 = normalize(vN0); vec2 su = vec2((vP.x + 2.3) / 4.8, vP.y / 1.6); bool fromTop = abs(n0.y) > abs(n0.z) * (vP.y > .95 ? 1.35 : 1.0) || (vP.y > .9 && abs(n0.x) > abs(n0.z) * 1.1);
        mk = fromTop ? (vP.y > .4 ? texture2D(uTop, vec2(su.x, .5 - vP.z * 2048. / 4.8 / 1024.)).rgb : vec3(0.)) : texture2D(uSide, su).rgb;
        if (!fromTop && vP.y > .955 && vP.y < .99 && false) mk = vec3(0.);
        glassy = step(.5, mk.r); if (uIn > .5 && (glassy > .5 || vP.y > .905 || (vP.x > -1.4 && vP.x < .98))) discard;
        // nose intake and rear grille
        if (vP.x > 2.3 && vP.y > .17 && vP.y < .38 && az < .72) { mk.g = 1.; } if (vP.x < -2.02 && vP.y < .52) mk.g = 1.;
        float weave = mod(floor(vP.x * 160.) + floor((fromTop ? vP.z : vP.y) * 160.), 2.);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.016 + .010 * weave), step(.5, mk.g)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.006, .008, .009), glassy); diffuseColor.rgb *= 1. - .85 * smoothstep(.2, .7, mk.b);
        if (!fromTop && vP.y < .9) { float dc = texture2D(uDec, vec2(vP.z > 0. ? su.x : (${(0.12 * 2).toFixed(2)} + 4.6) / 4.8 - su.x, su.y)).a; diffuseColor.rgb = mix(diffuseColor.rgb, uAcc, dc); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, .42, step(.5, mk.g)); roughnessFactor = mix(roughnessFactor, .03, glassy);');
  };
  return m;
}

const std = (color: number, roughness = 0.5, metalness = 0, extra: object = {}) => new MeshStandardMaterial({ color, roughness, metalness, ...extra });
function wheel(front: boolean, mats: { rubber: Material; rim: Material; disc: Material; dark: Material }): Group {
  const g = new Group(), R = front ? 0.349 : 0.366, w = front ? 0.275 : 0.335, rim = front ? 0.262 : 0.274, h = w / 2;
  const tyre = new LatheGeometry([[rim - 0.01, -h * 0.86], [rim + 0.012, -h * 0.98], [R - 0.045, -h * 1.02], [R - 0.012, -h * 0.93], [R, -h * 0.74], [R + 0.001, 0], [R, h * 0.74], [R - 0.012, h * 0.93], [R - 0.045, h * 1.02], [rim + 0.012, h * 0.98], [rim - 0.01, h * 0.86]].map(([a, b]) => new Vector2(a, b)), 48); tyre.rotateX(Math.PI / 2); g.add(new Mesh(tyre, mats.rubber));
  const barrel = new LatheGeometry([[rim, h * 0.9], [rim - 0.008, h * 0.86], [rim - 0.026, h * 0.4], [rim - 0.03, -h * 0.9]].map(([a, b]) => new Vector2(a, b)), 48); barrel.rotateX(Math.PI / 2); const bm = new Mesh(barrel, mats.rim); g.add(bm); (bm.material as MeshStandardMaterial).side = DoubleSide;
  // Ten slim twin spokes and a centre-lock nut. The outer face is +z.
  const sp = new Shape(); sp.moveTo(0.045, -0.018); sp.lineTo(rim - 0.012, -0.036); sp.lineTo(rim - 0.006, -0.018); sp.lineTo(0.10, -0.004); sp.lineTo(0.10, 0.004); sp.lineTo(rim - 0.006, 0.018); sp.lineTo(rim - 0.012, 0.036); sp.lineTo(0.045, 0.018); sp.closePath();
  const spoke = new ExtrudeGeometry(sp, { depth: 0.022, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.004, bevelSegments: 1 });
  { const p = spoke.attributes.position!; for (let i = 0; i < p.count; i++) { const r = Math.hypot(p.getX(i), p.getY(i)); p.setZ(i, p.getZ(i) + h * 0.5 + 0.045 * (r / rim) ** 2 - 0.0); } spoke.computeVertexNormals(); }
  for (let i = 0; i < 10; i++) { const m = new Mesh(spoke, mats.rim); m.rotation.z = i * Math.PI / 5; g.add(m); }
  const hub = new Mesh(new CylinderGeometry(0.052, 0.062, 0.05, 24), mats.rim); hub.rotation.x = Math.PI / 2; hub.position.z = h * 0.5 + 0.02; const nut = new Mesh(new CylinderGeometry(0.03, 0.038, 0.05, 6), mats.dark); nut.rotation.x = Math.PI / 2; nut.position.z = h * 0.5 + 0.05; g.add(hub, nut);
  const disc = new Mesh(new CylinderGeometry(front ? 0.204 : 0.195, front ? 0.204 : 0.195, 0.034, 40), mats.disc); disc.rotation.x = Math.PI / 2; disc.position.z = -0.005; g.add(disc); return g;
}

export class CarModel {
  readonly root = new Group(); private readonly body = new Group(); private readonly outside = new Group(); private readonly inside = new Group(); private readonly wheels: { hub: Group; spin: Object3D; side: number }[] = [];
  private readonly brake = std(0x3a0205, 0.35, 0, { emissive: 0xff1208, emissiveIntensity: 0.5 }); private readonly head = std(0xd8e2ea, 0.1, 0, { emissive: 0xeaf4ff, emissiveIntensity: 1.2 }); private readonly rev = std(0x999999, 0.3, 0, { emissive: 0xffffff, emissiveIntensity: 0 });
  readonly beams: SpotLight[] = []; private readonly wheelTurn = new Group(); private readonly inUniform = { value: 0 }; private readonly dial: CanvasTexture; private readonly dialC: CanvasRenderingContext2D; private readonly flap = new Group(); lights = false; swapped = false;

  constructor(color = 0xc9cdd0, accent = 0xc4141b) {
    const tex = sheets(), skin = paint(color, tex, this.inUniform, accent), carbon = std(0x121315, 0.38, 0.1), black = std(0x0a0a0b, 0.7), rim = std(0x2a2c2f, 0.35, 0.75), acc = new MeshPhysicalMaterial({ color: accent, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.05 }), body = new MeshPhysicalMaterial({ color, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.03 }), alloy = std(0xa8abae, 0.3, 0.9);
    const add = (p: Object3D, g: BufferGeometry, m: Material, x = 0, y = 0, z = 0) => { const o = new Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; p.add(o); return o; }, O = this.outside, both = (f: (s: number) => void) => { f(1); f(-1); };
    add(O, loft(BODY, (r) => [[0, r[10]!], [r[1]! * 0.8, r[10]!], [r[1]!, r[2]!], [r[3]!, r[4]! * 0.72], [r[3]!, r[4]! * 1.12], [r[5]! + (r[3]! - r[5]!) * 0.35, r[6]! - 0.045], [r[5]!, r[6]!], [r[7]!, r[8]!], [0, r[9]!]], 130, 44, 0.12), skin);
    add(O, loft(CABIN, (r) => [[r[1]! + 0.015, r[2]! - 0.09], [r[1]!, r[2]!], [(r[1]! * 0.55 + r[3]! * 0.45) + 0.02, r[2]! * 0.5 + r[4]! * 0.5], [r[3]!, r[4]!], [r[3]! * 0.62, r[4]! * 0.32 + r[5]! * 0.68], [0, r[5]!]], 96, 30, 0.1), skin);
    // Wheel arches: a lip over each, and a dark liner behind.
    const arch = (x: number, y: number, R: number, z: number) => both((s) => {
      const t = add(O, new TorusGeometry(R + 0.006, 0.017, 10, 40, Math.PI * 1.12), body, x, y, z * s); t.rotation.z = -Math.PI * 0.06; t.scale.z = 1.5;
      const l = add(O, new CylinderGeometry(R, R, 0.36, 36, 1, true, Math.PI * 0.42, Math.PI * 1.16), black, x, y, (z - 0.19) * s); l.rotation.set(Math.PI / 2, 0, 0); (l.material as MeshStandardMaterial).side = DoubleSide; const c = add(O, new CylinderGeometry(R, R, 0.01, 30), black, x, y, (z - 0.37) * s); c.rotation.x = Math.PI / 2; });
    arch(FX, 0.345, 0.392, 0.93); arch(RX, 0.358, 0.402, 0.935);
    // Splitter, dive planes, side blades, diffuser.
    const sp = new Shape(); sp.moveTo(2.10, -0.92); sp.bezierCurveTo(2.42, -0.90, 2.53, -0.55, 2.55, 0); sp.bezierCurveTo(2.53, 0.55, 2.42, 0.90, 2.10, 0.92); sp.lineTo(2.0, 0.7); sp.lineTo(2.0, -0.7); const sg = new ExtrudeGeometry(sp, { depth: 0.018, bevelEnabled: false }); sg.rotateX(Math.PI / 2); add(O, sg, carbon, 0, 0.115, 0);
    both((s) => { for (const [y, l] of [[0.30, 0.30], [0.42, 0.22]] as const) { const d = add(O, new BoxGeometry(l, 0.008, 0.075), carbon, 2.13, y, 0.93 * s); d.rotation.set(0.1 * s, 0.10 * s, 0.22); }
      add(O, new BoxGeometry(1.55, 0.05, 0.05), carbon, 0.28, 0.12, 0.90 * s); add(O, new BoxGeometry(0.26, 0.13, 0.012), carbon, -0.42, 0.17, 0.935 * s); });
    for (let i = -3; i <= 3; i++) add(O, new BoxGeometry(0.40, 0.085, 0.012), carbon, -1.90, 0.225, i * 0.16).rotation.z = -0.18; const df = add(O, new BoxGeometry(0.55, 0.014, 1.35), carbon, -1.88, 0.25, 0); df.rotation.z = -0.35;
    add(O, new BoxGeometry(3.6, 0.02, 1.5), black, 0.1, 0.115, 0);
    // Twin tailpipes in the middle.
    both((s) => { const p = add(O, new CylinderGeometry(0.058, 0.058, 0.20, 24, 1, true), alloy, -2.09, 0.36, 0.085 * s); p.rotation.z = Math.PI / 2; (p.material as MeshStandardMaterial).side = DoubleSide; const c = add(O, new CylinderGeometry(0.05, 0.05, 0.01, 20), black, -2.05, 0.36, 0.085 * s); c.rotation.z = Math.PI / 2; });
    // The swan-neck wing: as high as the roof, two elements, hung from above.
    const foil = (c: number, t: number) => { const s = new Shape(), n = 16, y = (u: number, k: number) => -c * 0.10 * Math.sin(Math.PI * u) + k * t * (1.48 * Math.sqrt(u) - 0.63 * u - 1.76 * u * u + 1.42 * u ** 3 - 0.51 * u ** 4) * c * 1.4; for (let i = 0; i <= n; i++) { const u = i / n; i ? s.lineTo(-u * c, y(u, 1)) : s.moveTo(0, 0); } for (let i = n; i >= 0; i--) s.lineTo(-(i / n) * c, y(i / n, -1)); return s; };
    const plane = (c: number, t: number, w: number, m: Material, p: Object3D, x: number, y: number, a: number) => { const g = new ExtrudeGeometry(foil(c, t), { depth: w, bevelEnabled: false }); g.translate(0, 0, -w / 2); const o = add(p, g, m, x, y, 0); o.rotation.z = a; return o; };
    plane(0.30, 0.11, 1.72, carbon, O, -1.80, 1.285, -0.06); this.flap.position.set(-2.095, 1.335, 0); O.add(this.flap); plane(0.145, 0.10, 1.72, carbon, this.flap, 0, 0, -0.42);
    both((s) => { const e = new Shape(); e.moveTo(-1.76, 1.25); e.lineTo(-1.80, 1.325); e.lineTo(-2.24, 1.415); e.lineTo(-2.26, 1.27); e.lineTo(-2.05, 1.205); const eg = new ExtrudeGeometry(e, { depth: 0.012, bevelEnabled: false }); add(O, eg, acc, 0, 0, 0.862 * s - 0.006);
      const n = new Shape(); n.moveTo(-1.72, 0.92); n.bezierCurveTo(-1.52, 1.10, -1.55, 1.36, -1.80, 1.375); n.lineTo(-1.98, 1.35); n.lineTo(-1.98, 1.325); n.lineTo(-1.84, 1.325); n.bezierCurveTo(-1.68, 1.31, -1.66, 1.12, -1.92, 0.90); add(O, new ExtrudeGeometry(n, { depth: 0.022, bevelEnabled: false }), carbon, 0, 0, 0.36 * s - 0.011);
      // roof fins
      add(O, new BoxGeometry(0.34, 0.035, 0.008), carbon, -0.42, 1.285, 0.40 * s); add(O, new BoxGeometry(0.34, 0.035, 0.008), carbon, -0.42, 1.295, 0.27 * s);
      // mirrors
      const mg = new SphereGeometry(0.1, 20, 14); mg.scale(0.75, 0.62, 1.05); add(O, mg, body, 0.60, 0.995, 0.955 * s); add(O, new BoxGeometry(0.045, 0.014, 0.22), carbon, 0.61, 0.935, 0.83 * s).rotation.x = -0.25 * s; add(O, new BoxGeometry(0.006, 0.085, 0.15), alloy, 0.523, 0.995, 0.96 * s);
      // headlamps: an upright oval lens with four bright points
      const lamp = new Group(); lamp.position.set(2.10, 0.665, 0.675 * s); lamp.rotation.set(0, -0.30 * s, 0.66); O.add(lamp); const bowl = new SphereGeometry(0.142, 28, 18); bowl.scale(0.5, 1.12, 0.92); add(lamp, bowl, std(0x0c0e10, 0.05, 0.1)); const lens = new SphereGeometry(0.03, 14, 10); for (const [y, z] of [[0.045, 0.040], [0.045, -0.040], [-0.045, 0.040], [-0.045, -0.040]] as const) add(lamp, lens, this.head, 0.054, y * 1.15, z * 1.15).scale.set(0.8, 0.55, 1.1); add(lamp, new SphereGeometry(0.036, 16, 12), this.head, 0.056, 0, 0).scale.set(0.6, 1, 1); const ringG = new TorusGeometry(0.138, 0.009, 8, 36); ringG.rotateY(Math.PI / 2); ringG.scale(1, 1.12, 0.92); add(lamp, ringG, body);
      // rear lamps
      const tl = new CatmullRomCurve3([new Vector3(-2.105, 0.742, 0.40 * s), new Vector3(-2.075, 0.752, 0.62 * s), new Vector3(-1.985, 0.765, 0.795 * s), new Vector3(-1.84, 0.775, 0.875 * s)]); add(O, new TubeGeometry(tl, 24, 0.024, 8), this.brake); add(O, new BoxGeometry(0.02, 0.03, 0.12), this.rev, -2.105, 0.60, 0.42 * s); });
    add(O, new BoxGeometry(0.03, 0.026, 0.90), this.brake, -2.112, 0.744, 0); add(O, new BoxGeometry(0.02, 0.02, 0.36), this.brake, -1.02, 1.17, 0);
    { const c = document.createElement('canvas'); c.width = 512; c.height = 110; const g = c.getContext('2d')!; const pl = (bg: string) => { g.fillStyle = bg; g.fillRect(0, 0, 512, 110); g.fillStyle = '#111'; g.font = 'bold 92px Arial'; g.textAlign = 'center'; g.fillText('NE22 GTR', 256, 88); const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; return t; };
      const p = (bg: string, x: number, y: number, r: number) => { const cc = pl(bg), im = document.createElement('canvas'); im.width = 512; im.height = 110; im.getContext('2d')!.drawImage(c, 0, 0); cc.image = im; const m = std(0xffffff, 0.45, 0, { map: cc }); const b = new BoxGeometry(0.012, 0.111, 0.52); const o = new Mesh(b, r > 0 ? [m, black, black, black, black, black] : [black, m, black, black, black, black]); o.position.set(x, y, 0); O.add(o); }; p('#f4f4ee', 2.475, 0.425, 1); p('#f0c520', -2.125, 0.60, -1); }
    // --- cockpit
    const I = this.inside, tr = std(0x2b2d31, 0.8), al = std(0x3a3d43, 0.95); 
    const dash = new Shape(); dash.moveTo(0.95, 0.60); dash.lineTo(0.97, 0.845); dash.bezierCurveTo(0.80, 0.895, 0.62, 0.895, 0.50, 0.865); dash.lineTo(0.46, 0.80); dash.lineTo(0.56, 0.60); const dg = new ExtrudeGeometry(dash, { depth: 1.46, bevelEnabled: false }); dg.translate(0, 0, -0.73); add(I, dg, al);
    const hood = new CylinderGeometry(0.21, 0.23, 0.20, 28, 1, true, 0, Math.PI); hood.rotateZ(Math.PI / 2); hood.rotateX(-Math.PI / 2); hood.scale(1, 0.55, 1); add(I, hood, std(0x1b1c1f, 0.9, 0, { side: DoubleSide }), 0.56, 0.86, 0.37);
    const cv = document.createElement('canvas'); cv.width = 768; cv.height = 256; this.dialC = cv.getContext('2d')!; this.dial = new CanvasTexture(cv); this.dial.colorSpace = SRGBColorSpace; const face = add(I, new BoxGeometry(0.004, 0.125, 0.38), new MeshStandardMaterial({ color: 0, emissive: 0xffffff, emissiveMap: this.dial, emissiveIntensity: 0.9 }), 0.535, 0.882, 0.37); face.rotation.z = -0.18; { const u = face.geometry.attributes.uv!; for (let i = 0; i < u.count; i++) u.setX(i, 1 - u.getX(i)); for (let i = 0; i < u.count; i++) u.setX(i, 1 - u.getX(i)); }
    this.wheelTurn.position.set(0.34, 0.705, 0.37); const col = new Group(); col.add(this.wheelTurn); I.add(col); const rimW = new TorusGeometry(0.176, 0.0165, 14, 48); rimW.rotateY(Math.PI / 2); add(this.wheelTurn, rimW, std(0x141416, 0.95)); add(this.wheelTurn, new BoxGeometry(0.03, 0.09, 0.12), tr); for (const [a, l] of [[0, 0.16], [Math.PI, 0.16], [Math.PI / 2, 0.16]] as const) { const o = add(this.wheelTurn, new BoxGeometry(0.014, 0.035, l), alloy); o.position.set(0, -Math.sin(a) * 0.09, Math.cos(a) * 0.09); o.rotation.x = a; } add(this.wheelTurn, new BoxGeometry(0.036, 0.022, 0.012), std(0xe8c21a, 0.6), 0, 0.176, 0); this.wheelTurn.rotation.order = 'ZXY';
    both((s) => { const pil = new TubeGeometry(new CatmullRomCurve3([new Vector3(0.96, 0.86, 0.70 * s), new Vector3(0.62, 1.055, 0.625 * s), new Vector3(0.36, 1.185, 0.575 * s), new Vector3(0.05, 1.25, 0.555 * s), new Vector3(-0.6, 1.215, 0.55 * s)]), 24, 0.030, 8); add(I, pil, tr); add(I, new BoxGeometry(1.5, 0.30, 0.05), al, 0.12, 0.74, 0.76 * s); add(I, new BoxGeometry(1.45, 0.02, 0.10), tr, 0.12, 0.89, 0.765 * s);
      const seat = new Group(); seat.position.set(-0.38, 0.30, 0.37 * s); I.add(seat); add(seat, new BoxGeometry(0.50, 0.10, 0.46), tr, 0.1, 0.05, 0); const back = add(seat, new BoxGeometry(0.09, 0.72, 0.44), tr, -0.20, 0.42, 0); back.rotation.z = 0.25; for (const q of [-0.22, 0.22]) add(seat, new BoxGeometry(0.24, 0.42, 0.05), std(0x1b1c1f, 0.5), -0.12, 0.36, q).rotation.z = 0.25; for (const q of [-0.09, 0.09]) add(seat, new BoxGeometry(0.02, 0.5, 0.05), std(accent, 0.8), -0.13, 0.42, q).rotation.z = 0.25; });
    add(I, new BoxGeometry(0.85, 0.03, 1.12), tr, -0.22, 1.262, 0); add(I, new BoxGeometry(0.05, 0.035, 1.15), tr, 0.22, 1.235, 0); add(I, new BoxGeometry(0.022, 0.05, 0.19), black, 0.31, 1.175, 0); add(I, new BoxGeometry(0.004, 0.042, 0.18), std(0xa9b9c6, 0.08, 1), 0.297, 1.175, 0); add(I, new BoxGeometry(0.9, 0.22, 0.24), al, 0.15, 0.50, 0); add(I, new BoxGeometry(0.01, 0.13, 0.26), std(0x05070a, 0.08), 0.47, 0.76, 0); add(I, new BoxGeometry(2.0, 0.02, 1.5), black, 0, 0.17, 0);
    { const bar = (p: number[][]) => add(I, new TubeGeometry(new CatmullRomCurve3(p.map(([x, y, z]) => new Vector3(x, y, z)), false, 'catmullrom', 0.1), 30, 0.021, 8), carbon); bar([[-0.62, 0.2, 0.62], [-0.64, 0.9, 0.62], [-0.66, 1.17, 0.46], [-0.66, 1.20, 0], [-0.66, 1.17, -0.46], [-0.64, 0.9, -0.62], [-0.62, 0.2, -0.62]]); bar([[-0.64, 1.1, 0.5], [-0.62, 0.25, -0.55]]); }
    this.body.add(O, I); this.body.position.y = -S.cg; this.root.add(this.body);
    // --- wheels
    const wm = { rubber: std(0x141415, 0.92), rim, disc: std(0x6d6b68, 0.45, 0.5), dark: std(0x9b1c1f, 0.4, 0.6) }, cal = std(0xe3b71c, 0.4);
    for (const [x, z, f] of [[FX, -S.trackF / 2, 1], [FX, S.trackF / 2, 1], [RX, -S.trackR / 2, 0], [RX, S.trackR / 2, 0]] as const) { const hub = new Group(), turn = new Group(), w = wheel(!!f, wm), side = Math.sign(z); w.traverse((o) => { (o as Mesh).castShadow = true; }); if (side < 0) w.rotation.y = Math.PI; turn.add(w); hub.add(turn); const c = new Mesh(new BoxGeometry(0.075, 0.23, 0.07), cal); c.position.set(f ? -0.155 : 0.15, 0.06, 0.02 * side); hub.add(c); hub.position.set(x, 0, z); this.root.add(hub); this.wheels.push({ hub, spin: turn, side }); }
    // --- headlight beams
    both((s) => { const l = new SpotLight(0xf2f6ff, 0, 95, 0.52, 0.75, 1.55); l.position.set(2.0, 0.66 - S.cg, 0.66 * s); l.target.position.set(22, -0.75, 2.2 * s); this.root.add(l, l.target); this.beams.push(l); });
  }

  /** Drop a .glb into assets/car/ and it replaces the outside of this model; see README.md. */
  async swap(url: string): Promise<void> {
    const g = (await new GLTFLoader().loadAsync(url)).scene; g.updateMatrixWorld(true); this.outside.clear(); this.outside.add(g); g.traverse((o) => { const m = o as Mesh; if (m.isMesh) { m.castShadow = m.receiveShadow = true; } });
    const named = ['FL', 'FR', 'RL', 'RR'].map((n) => g.getObjectByName(`wheel_${n}`)); if (named.every(Boolean)) named.forEach((n, i) => { const w = this.wheels[i]!; w.spin.clear(); n!.position.set(0, 0, 0); w.spin.add(n!); w.hub.children.slice(1).forEach((c) => (c.visible = false)); }); this.swapped = true;
  }

  view(inside: boolean): void { this.inUniform.value = inside ? 1 : 0; this.inside.visible = inside || !this.swapped; }
  update(v: Vehicle, pos: Vector3, night: number, dt: number): void {
    this.root.position.copy(pos);
    v.wheels.forEach((w, i) => { const m = this.wheels[i]!; m.hub.position.y += (w.r - S.cg + w.comp - m.hub.position.y) * Math.min(1, dt * 40); m.hub.rotation.y = w.steer; m.spin.rotation.z = -(w.angle % (Math.PI * 2)); });
    const on = this.lights || night > 0.35; this.brake.emissiveIntensity = v.pedal.brake > 0.05 ? 5 : on ? 1.1 : 0.25; this.head.emissiveIntensity = on ? 7 : 1.4; this.rev.emissiveIntensity = v.gear < 0 ? 3 : 0; for (const b of this.beams) { b.intensity = on ? 260 * (0.25 + night * 0.75) : 0; b.visible = on; }
    this.wheelTurn.rotation.set(v.steer * 7.5, 0, -0.42); this.flap.rotation.z = v.speed > 45 && v.pedal.brake < 0.1 && v.pedal.gas > 0.6 ? 0.38 : v.pedal.brake > 0.5 && v.speed > 25 ? -0.5 : 0;
  }
  dash(v: Vehicle): void {
    const g = this.dialC, r = Math.min(1, v.rpm / 10000); g.fillStyle = '#04060a'; g.fillRect(0, 0, 768, 256); g.lineWidth = 9; g.strokeStyle = '#2a3038'; g.beginPath(); g.arc(384, 138, 100, Math.PI * 0.75, Math.PI * 2.25); g.stroke(); g.strokeStyle = '#c01818'; g.beginPath(); g.arc(384, 138, 100, Math.PI * (0.75 + 1.5 * 0.9), Math.PI * 2.25); g.stroke(); g.fillStyle = '#dfe6ee'; g.font = '16px Arial'; g.textAlign = 'center'; for (let i = 0; i <= 10; i++) { const a = Math.PI * (0.75 + 0.15 * i); g.fillText(String(i), 384 + Math.cos(a) * 78, 144 + Math.sin(a) * 78); }
    const a = Math.PI * (0.75 + 1.5 * r); g.strokeStyle = '#ff4030'; g.lineWidth = 6; g.beginPath(); g.moveTo(384 + Math.cos(a) * 40, 138 + Math.sin(a) * 40); g.lineTo(384 + Math.cos(a) * 104, 138 + Math.sin(a) * 104); g.stroke(); g.fillStyle = '#fff'; g.font = 'bold 60px Arial'; g.fillText(v.gear < 0 ? 'R' : v.gear === 0 ? 'N' : String(v.gear), 384, 158); g.font = 'bold 74px Arial'; g.fillText(String(Math.round(Math.abs(v.speed) * 2.237)), 128, 150); g.font = '20px Arial'; g.fillStyle = '#8d98a5'; g.fillText('mph', 128, 184); g.fillText(v.tc ? 'TC on' : 'TC off', 640, 120); g.fillText(v.auto ? 'PDK auto' : 'PDK manual', 640, 156);
    if (v.rpm > 8300) { g.fillStyle = Math.floor(performance.now() / 60) % 2 ? '#2b7bff' : '#ff2020'; g.fillRect(180, 6, 408, 16); } this.dial.needsUpdate = true;
  }
}
