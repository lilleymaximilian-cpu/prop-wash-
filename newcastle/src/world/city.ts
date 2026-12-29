import RAPIER from '@dimforge/rapier3d-compat';
import { BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Path, Quaternion, Shape, ShapeGeometry, SRGBColorSpace, TextureLoader, Vector3, type Color, type Material, type Object3D, type Texture } from 'three';
import { Heights, json, readChunk, sheet, type Gate, type Net, type RawMesh, type Teleport } from './data';
import { env, facadeMaterial, groundMaterial, lampMap, outdoors } from './shading';
import { kinds, type Kind } from './props';

export interface Quality { name: string; view: number; detail: number; props: number; shadow: number; pixel: number; half: boolean; cheap: boolean; aniso: number; post: boolean; traffic: number }
export const QUALITY: Record<string, Quality> = {
  low: { name: 'low', view: 450, detail: 180, props: 0.5, shadow: 1024, pixel: 0.8, half: true, cheap: true, aniso: 2, post: false, traffic: 14 },
  medium: { name: 'medium', view: 800, detail: 300, props: 0.8, shadow: 2048, pixel: 1, half: false, cheap: false, aniso: 4, post: true, traffic: 26 },
  high: { name: 'high', view: 1500, detail: 450, props: 1.15, shadow: 4096, pixel: 1.5, half: false, cheap: false, aniso: 8, post: true, traffic: 38 },
};
const STATIC = 0x0001ffff, PROP = 0x0004ffff, NEAR = 170;
interface Chunk { key: string; cx: number; cz: number; group: Group; detail: Group; inst: Record<string, Float32Array>; raw: { pos: Float32Array; idx: Uint32Array; wall: boolean }[]; bodies: RAPIER.Collider[]; state: 'loading' | 'ready' }
interface Pool { kind: Kind; name: string; v: number; mesh: InstancedMesh; extra?: InstancedMesh; cap: number }

export class City {
  readonly root = new Group(); readonly chunks = new Map<string, Chunk>(); readonly pools: Pool[] = [];
  private queue: { key: string; i: number; j: number; d: number }[] = []; private busy = 0; private lastFill = new Vector3(1e9, 0, 0); private dirty = true;
  private props = new Map<string, RAPIER.Collider>(); private hollow: RAPIER.Collider[] = []; gateMesh: InstancedMesh | null = null;
  private constructor(readonly net: Net, readonly heights: Heights, readonly places: { gates: Gate[]; teleports: Teleport[] }, readonly q: Quality, readonly world: RAPIER.World, private readonly mats: Record<string, Material>) {}

  static async load(world: RAPIER.World, q: Quality, tick: (s: string) => void): Promise<City> {
    tick('Reading the map'); const [net, places, hb, lb, gs, fs, walls, water] = await Promise.all([json<Net>('data/roads.json'), json<{ gates: Gate[]; teleports: Teleport[] }>('data/places.json'), fetch('data/height.bin').then((r) => r.arrayBuffer()), fetch('data/lamps.bin').then((r) => r.arrayBuffer()), json<{ size: number[] }>('textures/ground.json'), json<{ name: string }[]>('textures/facade.json'), json<{ k: string; h: number; p: number[] }[]>('data/walls.json'), json<{ level: number; river: Poly[]; ponds: (Poly & { level: number })[] }>('data/water.json')]);
    tick('Loading surfaces'); const [ga, gn, fa, fn] = await Promise.all([sheet('textures/ground-a.webp', true, q.aniso, q.half, 'textures/ground-m.webp'), sheet('textures/ground-n.webp', false, q.aniso, q.half), sheet('textures/facade-a.webp', true, q.aniso, q.half, 'textures/facade-m.webp'), sheet('textures/facade-n.webp', false, q.aniso, q.half)]);
    const tl = new TextureLoader(), tex = async (u: string, srgb = true): Promise<Texture> => { const t = await tl.loadAsync(u); if (srgb) t.colorSpace = SRGBColorSpace; t.anisotropy = q.aniso; t.flipY = false; return t; };
    const [signs, words] = await Promise.all([tex('textures/signs.webp'), tex('textures/words.png', false)]);
    tick('Lighting the street lamps'); lampMap(net, new Float32Array(lb), q.half ? 1024 : 2048);
    const at = (n: string) => fs.findIndex((f) => f.name === n), off = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
    const mark = outdoors(new MeshStandardMaterial({ roughness: 0.62, ...off }), 0.9), b0 = mark.onBeforeCompile;
    mark.onBeforeCompile = (s, r) => { b0.call(mark, s, r); s.vertexShader = 'attribute vec4 paint; flat varying float vP;\n' + s.vertexShader.replace('#include <uv_vertex>', 'vP = paint.x;'); s.fragmentShader = 'flat varying float vP;\n' + s.fragmentShader.replace('#include <map_fragment>', 'float wear = vn(vW.xz * 6.) * .6 + vn(vW.xz * 23.) * .4; if (wear < .22) discard; diffuseColor.rgb = (vP < .5 ? vec3(.74) : vP < 1.5 ? vec3(.72, .50, .06) : vec3(.35, .07, .05)) * (.72 + .4 * wear);'); }; mark.customProgramCacheKey = () => 'mark';
    const sign = outdoors(new MeshStandardMaterial({ map: signs, roughness: 0.5, emissiveMap: signs, emissive: 0xffffff }), 0.4), b1 = sign.onBeforeCompile;
    sign.onBeforeCompile = (s, r) => { b1.call(sign, s, r); s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance *= uNight * .5;'); }; sign.customProgramCacheKey = () => 'sign';
    const mats = { ground: groundMaterial(ga, gn, gs.size, q.cheap), bld: facadeMaterial(fa, fn, { shop: [at('shopOld'), at('shopOldB'), at('shopNew'), at('lobby'), at('pub')], dark: [] }), mark, sign, word: outdoors(new MeshStandardMaterial({ color: 0xc8c8c4, alphaMap: words, alphaTest: 0.4, roughness: 0.62, ...off }), 0.9) };
    const c = new City(net, new Heights(new Int16Array(hb), net), places, q, world, mats);
    c.water(water); c.walls(walls); c.makePools(); return c;
  }

  private water(w: { level: number; river: Poly[]; ponds: (Poly & { level: number })[] }): void {
    const m = new MeshStandardMaterial({ color: 0x3a4238, roughness: 0.12, metalness: 0 });
    m.onBeforeCompile = (s) => { for (const k in env) s.uniforms[k] = env[k]!;
      s.vertexShader = 'varying vec3 vW;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vW = (modelMatrix * vec4(position, 1.)).xyz;');
      s.fragmentShader = `varying vec3 vW; uniform float uTime, uNight; uniform sampler2D uLamps; uniform vec4 uArea; uniform vec3 uLampCol;
        float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
        float hw(vec2 p){ return vn(p * .22 + uTime * vec2(.16, .1)) * 1.3 + vn(p * .7 - uTime * vec2(.3, .22)) * .5 + vn(p * 2.3 + uTime * vec2(.5, -.4)) * .16; }\n` + s.fragmentShader
        .replace('#include <normal_fragment_maps>', 'float dd = length(vW - cameraPosition), ff = 1. / (1. + dd * .010); vec2 e = vec2(.12, 0.); float h0 = hw(vW.xz); vec3 nw = normalize(vec3((h0 - hw(vW.xz + e.xy)) * ff * 1.5, 1., (h0 - hw(vW.xz + e.yx)) * ff * 1.5)); normal = normalize((viewMatrix * vec4(nw, 0.)).xyz);')
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>
          if (uNight > .01) { vec3 V = normalize(vW - cameraPosition); vec3 R = reflect(V, nw); R.y = max(R.y, .03); float acc = 0.; for (int i = 0; i < 8; i++) { float hh = 5. + float(i) * 2.5; vec2 p = vW.xz + R.xz / R.y * hh; acc += texture2D(uLamps, (p - uArea.xy) / uArea.z).r; } reflectedLight.indirectSpecular += uLampCol * acc * .05 * uNight; }`); };
    const make = (p: Poly, y: number) => { const sh = new Shape(); const ring = (v: number[], s: Path) => { for (let i = 0; i < v.length; i += 2) i ? s.lineTo(v[i]!, v[i + 1]!) : s.moveTo(v[i]!, v[i + 1]!); }; ring(p.v, sh); for (const h of p.h ?? []) { const q = new Path(); ring(h, q); sh.holes.push(q); } const g = new ShapeGeometry(sh); g.rotateX(-Math.PI / 2); const o = new Mesh(g, m); o.position.y = y; o.receiveShadow = true; this.root.add(o); };
    for (const r of w.river) make(r, w.level); for (const r of w.ponds) make(r, r.level);
  }

  /** Walls, fences, hedges and the quayside railing. */
  private walls(l: { k: string; h: number; p: number[] }[]): void {
    const sets: Record<string, { pos: number[]; idx: number[] }> = {};
    for (const w of l) {
      const k = w.k === 'hedge' ? 'hedge' : w.k === 'quay' || w.k === 'fence' ? 'rail' : 'wall', s = (sets[k] ??= { pos: [], idx: [] }), n = w.p.length / 3, t = k === 'hedge' ? 0.4 : k === 'wall' ? 0.16 : 0;
      if (k === 'rail') { // posts and three bars
        for (let i = 0; i < n; i++) { const x = w.p[i * 3]!, y = w.p[i * 3 + 2]!, z = -w.p[i * 3 + 1]!; bar(s, x, y, z, x, y + w.h, z, 0.05); if (i + 1 < n) for (const h of [1, 0.66, 0.33]) bar(s, x, y + w.h * h, z, w.p[i * 3 + 3]!, w.p[i * 3 + 5]! + w.h * h, -w.p[i * 3 + 4]!, 0.03); }
        const v: number[] = [], ix: number[] = []; for (let i = 0; i < n; i++) { v.push(w.p[i * 3]!, w.p[i * 3 + 2]! - 0.4, -w.p[i * 3 + 1]!, w.p[i * 3]!, w.p[i * 3 + 2]! + w.h, -w.p[i * 3 + 1]!); if (i + 1 < n) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
        if (ix.length) this.world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(v), new Uint32Array(ix)).setCollisionGroups(PROP));
      } else {
        const start = s.pos.length / 3, v0 = s.pos.length;
        for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = w.p[b * 3]! - w.p[a * 3]!, dy = w.p[b * 3 + 1]! - w.p[a * 3 + 1]!, q = Math.hypot(dx, dy) || 1, nx = -dy / q * t, ny = dx / q * t, x = w.p[i * 3]!, y = w.p[i * 3 + 1]!, z = w.p[i * 3 + 2]!; s.pos.push(x + nx, z - 0.5, -y - ny, x + nx, z + w.h, -y - ny, x - nx, z + w.h, -y + ny, x - nx, z - 0.5, -y + ny); if (i + 1 < n) for (let k2 = 0; k2 < 3; k2++) { const o = start + i * 4 + k2; s.idx.push(o, o + 4, o + 5, o, o + 5, o + 1); } }
        const v = new Float32Array(s.pos.slice(v0)), ix: number[] = []; for (let i = 0; i + 1 < n; i++) for (let k2 = 0; k2 < 3; k2++) { const o = i * 4 + k2; ix.push(o, o + 4, o + 5, o, o + 5, o + 1); }
        if (ix.length) this.world.createCollider(RAPIER.ColliderDesc.trimesh(v, new Uint32Array(ix)).setCollisionGroups(PROP));
      }
    }
    for (const [k, s] of Object.entries(sets)) { const g0 = new BufferGeometry(); g0.setAttribute('position', new BufferAttribute(new Float32Array(s.pos), 3)); g0.setIndex(new BufferAttribute(new Uint32Array(s.idx), 1)); const g = k === 'rail' ? g0 : g0.toNonIndexed(); g.computeVertexNormals(); const m = outdoors(new MeshStandardMaterial({ color: k === 'hedge' ? 0x35482a : k === 'wall' ? 0x8c7f6c : 0x2b3033, roughness: k === 'rail' ? 0.5 : 0.95, side: DoubleSide })); if (k !== 'rail') grain(m); const o = new Mesh(g, m); o.castShadow = k !== 'rail'; o.receiveShadow = true; this.root.add(o); }
  }

  private makePools(): void {
    for (const [name, kind] of Object.entries(kinds())) for (let v = 0; v < kind.variants; v++) {
      const cap = name === 'car' ? 700 : name === 'tree' ? 900 : name === 'lamp' ? 900 : 160, make = (g: BufferGeometry, m: Material, cast: boolean) => { const o = new InstancedMesh(g, m, cap); o.instanceMatrix.setUsage(DynamicDrawUsage); o.frustumCulled = false; o.count = 0; o.castShadow = cast; o.receiveShadow = true; this.root.add(o); return o; };
      this.pools.push({ kind, name, v, cap, mesh: make(kind.geo(v), kind.mat, !!kind.shadow), extra: kind.extra ? make(kind.extra.geo(v), kind.extra.mat, !!kind.shadow) : undefined });
    }
  }

  private key(x: number, z: number): [number, number] { return [Math.floor((x - this.net.x0) / this.net.chunk), Math.floor((-z - this.net.y0) / this.net.chunk)]; }

  private async fetchChunk(i: number, j: number): Promise<void> {
    const key = `${i}_${j}`, C = this.net.chunk, x0 = this.net.x0 + i * C, z0 = -(this.net.y0 + j * C), c: Chunk = { key, cx: x0 + C / 2, cz: z0 - C / 2, group: new Group(), detail: new Group(), inst: {}, raw: [], bodies: [], state: 'loading' };
    this.chunks.set(key, c); const [g, b, s] = await Promise.all(['g', 'b', 's'].map((p) => readChunk(`data/chunks/${p}_${key}.bin`)));
    if (this.chunks.get(key) !== c) return;
    const add = (m: RawMesh, mat: Material, parent: Group, shadow: boolean, wall: boolean | null, prep?: (g: BufferGeometry, m: RawMesh) => void): void => {
      const geo = new BufferGeometry(), pos = m.pos as Int16Array, idx = m.idx as Uint16Array; geo.setAttribute('position', new BufferAttribute(pos, 3));
      if (m.nor) geo.setAttribute('normal', new BufferAttribute(m.nor as Int8Array, 4, true)); else { const n = new Int8Array(pos.length); for (let k = 1; k < n.length; k += 3) n[k] = 127; geo.setAttribute('normal', new BufferAttribute(n, 3, true)); }
      geo.setIndex(new BufferAttribute(idx, 1)); prep?.(geo, m); const o = new Mesh(geo, mat); o.scale.setScalar(1 / 128); o.position.set(x0, 0, z0); o.castShadow = shadow; o.receiveShadow = true; o.updateMatrixWorld(); o.matrixAutoUpdate = false; parent.add(o);
      if (wall !== null) { const p = new Float32Array(pos.length); for (let k = 0; k < pos.length; k += 3) { p[k] = pos[k]! / 128 + x0; p[k + 1] = pos[k + 1]! / 128; p[k + 2] = pos[k + 2]! / 128 + z0; } c.raw.push({ pos: p, idx: new Uint32Array(idx), wall }); }
    };
    const kind = (geo: BufferGeometry, m: RawMesh) => { const n = (m.pos as Int16Array).length / 3, a = new Uint8Array(n), ix = m.idx as Uint16Array; for (const [mt, st, ct] of m.groups as [number, number, number][]) for (let k = st; k < st + ct; k++) a[ix[k]!] = mt; geo.setAttribute('mat', new BufferAttribute(a, 1)); };
    if (g?.ground) add(g.ground, this.mats.ground!, c.group, false, false, kind); if (g?.deck) add(g.deck, this.mats.ground!, c.group, true, false, kind); for (const k of ['pad', 'pad2']) if (g?.[k]) add(g[k], this.mats.ground!, c.group, false, false, kind);
    if (b?.bld) add(b.bld, this.mats.bld!, c.group, true, true, (geo, m) => { geo.setAttribute('uv', new BufferAttribute(m.uv as Uint16Array, 2)); geo.setAttribute('mat', new BufferAttribute(m.mat as Uint8Array, 2)); geo.setAttribute('tint', new BufferAttribute(m.col as Uint8Array, 4)); });
    if (b?.sign) add(b.sign, this.mats.sign!, c.detail, false, null, (geo, m) => geo.setAttribute('uv', new BufferAttribute(m.uv as Uint16Array, 2, true)));
    if (s?.mark) add(s.mark, this.mats.mark!, c.detail, false, null, (geo, m) => geo.setAttribute('paint', new BufferAttribute(m.col as Uint8Array, 4)));
    if (s?.word) add(s.word, this.mats.word!, c.detail, false, null, (geo, m) => geo.setAttribute('uv', new BufferAttribute(m.uv as Uint16Array, 2, true)));
    for (const [k, m] of Object.entries(s ?? {})) if (k.startsWith('i:')) c.inst[k.slice(2)] = m.inst as Float32Array;
    this.root.add(c.group, c.detail); c.state = 'ready'; this.dirty = true;
  }
  private drop(c: Chunk): void { this.chunks.delete(c.key); this.root.remove(c.group, c.detail); for (const g of [c.group, c.detail]) g.traverse((o: Object3D) => (o as Mesh).geometry?.dispose()); for (const b of c.bodies) this.world.removeCollider(b, false); this.dirty = true; }

  private solidify(c: Chunk): void { for (const r of c.raw) if (r.idx.length) c.bodies.push(this.world.createCollider(RAPIER.ColliderDesc.trimesh(r.pos, r.idx, RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES).setCollisionGroups(STATIC).setFriction(0.5))); }

  /** Keep the right pieces loaded round the car. */
  update(p: Vector3, cam: Vector3): void {
    const C = this.net.chunk, V = this.q.view, [ci, cj] = this.key(p.x, p.z), R = Math.ceil(V / C) + 1;
    if (this.queue.length === 0 && this.busy === 0 || Math.random() < 0.1) { this.queue = [];
      for (let j = cj - R; j <= cj + R; j++) for (let i = ci - R; i <= ci + R; i++) { if (i < 0 || j < 0 || i >= (this.net.x1 - this.net.x0) / C || j >= (this.net.y1 - this.net.y0) / C) continue; const d = Math.hypot(this.net.x0 + (i + 0.5) * C - p.x, -(this.net.y0 + (j + 0.5) * C) - p.z); if (d < V + 70 && !this.chunks.has(`${i}_${j}`)) this.queue.push({ key: `${i}_${j}`, i, j, d }); }
      this.queue.sort((a, b) => a.d - b.d); }
    while (this.busy < 5 && this.queue.length) { const q = this.queue.shift()!; if (this.chunks.has(q.key)) continue; this.busy++; void this.fetchChunk(q.i, q.j).finally(() => this.busy--); }
    let built = 0;
    for (const c of this.chunks.values()) { if (c.state !== 'ready') continue; const d = Math.hypot(c.cx - p.x, c.cz - p.z); if (d > V + 260) { this.drop(c); continue; }
      c.detail.visible = Math.hypot(c.cx - cam.x, c.cz - cam.z) < this.q.detail + 90;
      if (d < NEAR && !c.bodies.length && (built === 0 || d < 100)) { this.solidify(c); built++; } else if (d > NEAR + 90 && c.bodies.length) { for (const b of c.bodies) this.world.removeCollider(b, false); c.bodies = []; } }
    if (this.dirty || this.lastFill.distanceTo(cam) > 14) { this.dirty = false; this.lastFill.copy(cam); this.fill(cam); }
    this.nearProps(p);
  }
  /** Everything within reach of a new spot, before you're put there. */
  async settle(x: number, z: number, r = 200): Promise<void> {
    const C = this.net.chunk, [ci, cj] = this.key(x, z), l: Promise<void>[] = [], R = Math.ceil(r / C);
    for (let j = cj - R; j <= cj + R; j++) for (let i = ci - R; i <= ci + R; i++) if (i >= 0 && j >= 0 && i < (this.net.x1 - this.net.x0) / C && j < (this.net.y1 - this.net.y0) / C && !this.chunks.has(`${i}_${j}`)) l.push(this.fetchChunk(i, j));
    await Promise.all(l); while ([...this.chunks.values()].some((c) => c.state === 'loading')) await new Promise((f) => setTimeout(f, 20));
    for (const c of this.chunks.values()) if (Math.hypot(c.cx - x, c.cz - z) < NEAR && !c.bodies.length) this.solidify(c);
  }
  get facade(): Material { return this.mats.bld!; }
  get loading(): number { return this.queue.length + this.busy; }

  private readonly m4 = new Matrix4(); private readonly qt = new Quaternion(); private readonly up = new Vector3(0, 1, 0); private readonly a = new Vector3(); private readonly s = new Vector3();
  private fill(cam: Vector3): void {
    for (const p of this.pools) {
      const far = p.kind.far * this.q.props, f2 = far * far; let n = 0;
      const near = [...this.chunks.values()].filter((c) => c.inst[p.name] && Math.hypot(c.cx - cam.x, c.cz - cam.z) < far + 91).sort((a, b) => Math.hypot(a.cx - cam.x, a.cz - cam.z) - Math.hypot(b.cx - cam.x, b.cz - cam.z));
      for (const c of near) { const l = c.inst[p.name]!; for (let i = 0; i < l.length && n < p.cap; i += 6) { const v = l[i + 4]!; if ((p.kind.pick ? p.kind.pick(v) : 0) !== p.v) continue; const x = l[i]!, z = l[i + 2]!; if ((x - cam.x) ** 2 + (z - cam.z) ** 2 > f2) continue;
        this.m4.compose(this.a.set(x, l[i + 1]!, z), this.qt.setFromAxisAngle(this.up, l[i + 3]!), this.s.setScalar(l[i + 5]!)); p.mesh.setMatrixAt(n, this.m4); p.extra?.setMatrixAt(n, this.m4); if (p.kind.tint) p.mesh.setColorAt(n, p.kind.tint(v) as Color); n++; } }
      for (const o of [p.mesh, p.extra]) if (o) { o.count = n; o.visible = n > 0; o.instanceMatrix.needsUpdate = true; } if (p.mesh.instanceColor) p.mesh.instanceColor.needsUpdate = true;
    }
  }
  /** Solid street furniture, only close to the car. */
  private nearProps(p: Vector3): void {
    const R = 32, keep = new Set<string>();
    for (const c of this.chunks.values()) { if (Math.hypot(c.cx - p.x, c.cz - p.z) > 128) continue;
      for (const pool of this.solidKinds) { const l = c.inst[pool.name]; if (!l) continue; for (let i = 0; i < l.length; i += 6) { const x = l[i]!, z = l[i + 2]!; if ((x - p.x) ** 2 + (z - p.z) ** 2 > R * R) continue; const id = `${c.key}${pool.name}${i}`; keep.add(id); if (this.props.has(id)) continue; const s = pool.solid!, y = l[i + 1]!, d = s === 'post' ? RAPIER.ColliderDesc.cylinder(1.2, pool.name === 'tree' ? 0.22 : 0.09).setTranslation(x, y + 1.2, z) : RAPIER.ColliderDesc.cuboid(s[0] / 2, s[1] / 2, s[2] / 2).setTranslation(x, y + s[1] / 2 + 0.1, z).setRotation(this.qt.setFromAxisAngle(this.up, l[i + 3]!)); this.props.set(id, this.world.createCollider(d.setCollisionGroups(PROP).setFriction(0.3))); } } }
    for (const [id, b] of this.props) if (!keep.has(id)) { this.world.removeCollider(b, false); this.props.delete(id); }
  }
  private readonly solidKinds = Object.entries(kinds()).filter(([, k]) => k.solid).map(([name, k]) => ({ name, solid: k.solid }));

  /** "Obey access": rising bollards across every restricted street. */
  setGates(on: boolean): void {
    for (const b of this.hollow) this.world.removeCollider(b, false); this.hollow = []; if (this.gateMesh) { this.root.remove(this.gateMesh); this.gateMesh = null; } if (!on) return;
    const l: [number, number, number][] = [];
    for (const g of this.places.gates) { const n = Math.max(2, Math.round(g.w / 1.5) + 1), nx = -Math.sin(g.r), ny = Math.cos(g.r); for (let i = 0; i < n; i++) { const o = (i / (n - 1) - 0.5) * g.w, x = g.x + nx * o, y = g.y + ny * o; l.push([x, Math.abs(this.heights.at(x, -y) - g.z) < 0.6 ? this.heights.at(x, -y) : g.z, -y]); }
      this.hollow.push(this.world.createCollider(RAPIER.ColliderDesc.cuboid(0.09, 0.7, g.w / 2).setTranslation(g.x, g.z + 0.5, -g.y).setRotation(this.qt.setFromAxisAngle(this.up, g.r)).setCollisionGroups(PROP))); }
    const bol = this.pools.find((p) => p.name === 'bollard')!, m = new InstancedMesh(bol.mesh.geometry, bol.mesh.material, l.length); l.forEach((p, i) => m.setMatrixAt(i, this.m4.makeTranslation(...p))); m.frustumCulled = false; this.gateMesh = m; this.root.add(m);
  }
}
interface Poly { v: number[]; h?: number[][] }
function bar(s: { pos: number[]; idx: number[] }, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r: number): void {
  const dx = x1 - x0, dz = z1 - z0, q = Math.hypot(dx, dz), v = q < 1e-3, nx = v ? r : (-dz / q) * r, nz = v ? 0 : (dx / q) * r, ux = 0, uy = v ? 0 : r, uz = v ? r : 0, b = s.pos.length / 3;
  for (const [x, y, z] of [[x0, y0, z0], [x1, y1, z1]] as const) for (const [a, c] of [[1, 1], [-1, 1], [-1, -1], [1, -1]] as const) s.pos.push(x + nx * a + ux * c, y + uy * c, z + nz * a + uz * c);
  for (let k = 0; k < 4; k++) { const n = (k + 1) % 4; s.idx.push(b + k, b + 4 + k, b + 4 + n, b + k, b + 4 + n, b + n); }
}
function grain(m: MeshStandardMaterial): void { const f = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { f.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', 'diffuseColor.rgb *= .7 + .45 * vn(vW.xz * 2.1 + vW.y * 3.) + .15 * vn(vec2(vW.x + vW.z, vW.y * 2.) * 6.);'); }; m.customProgramCacheKey = () => 'grain'; }
