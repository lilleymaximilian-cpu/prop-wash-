import { BufferAttribute, BufferGeometry, Data3DTexture, LinearFilter, LinearMipmapNearestFilter, Mesh, RGFormat, RepeatWrapping, UnsignedByteType, Vector3, type Object3D } from 'three';

/*
 * What makes the guns read as solid, machined things rather than blocks, all
 * worked out once when a gun is built so that it costs nothing to draw:
 * normals that roll round each edge while the flats stay flat, soft shading
 * baked into gaps and under parts, and a small block of grain the shader
 * looks up instead of working noise out for every pixel.
 */

const near = (v: number): number => Math.round(v * 5e4) + 65536;

/**
 * Smooth `geo` across every edge gentler than `crease` (rad), each face
 * counting by its size: a small bevel bends into its big neighbours, which
 * stay flat, so light rolls over an edge as it does on a real chamfer.
 */
export function smooth(geo: BufferGeometry, crease = 0.96): BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const p = g.getAttribute('position').array as Float32Array;
  const corners = p.length / 3;
  const face = new Float32Array(corners); // each corner's face normal × area, three numbers per face
  const unit = new Float32Array(corners);
  for (let i = 0; i < p.length; i += 9) {
    const ax = p[i + 3]! - p[i]!, ay = p[i + 4]! - p[i + 1]!, az = p[i + 5]! - p[i + 2]!;
    const bx = p[i + 6]! - p[i]!, by = p[i + 7]! - p[i + 1]!, bz = p[i + 8]! - p[i + 2]!;
    const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx;
    const l = Math.hypot(x, y, z) || 1;
    const f = i / 3;
    face[f] = x; face[f + 1] = y; face[f + 2] = z;
    unit[f] = x / l; unit[f + 1] = y / l; unit[f + 2] = z / l;
  }
  const at = new Map<number, number[]>();
  for (let c = 0; c < corners; c++) {
    const key = (near(p[c * 3]!) * 131072 + near(p[c * 3 + 1]!)) * 131072 + near(p[c * 3 + 2]!);
    const list = at.get(key);
    if (list) list.push(c);
    else at.set(key, [c]);
  }
  const n = new Float32Array(p.length);
  const limit = Math.cos(crease);
  for (const list of at.values()) for (const c of list) {
    const f = c - (c % 3);
    let x = 0, y = 0, z = 0;
    for (const o of list) {
      const k = o - (o % 3);
      if (unit[f]! * unit[k]! + unit[f + 1]! * unit[k + 1]! + unit[f + 2]! * unit[k + 2]! < limit) continue;
      x += face[k]!; y += face[k + 1]!; z += face[k + 2]!;
    }
    const l = Math.hypot(x, y, z) || 1;
    n[c * 3] = x / l; n[c * 3 + 1] = y / l; n[c * 3 + 2] = z / l;
  }
  g.setAttribute('normal', new BufferAttribute(n, 3));
  return g;
}

/** Every geometry in a gun's material carries `occ` (0 open – 1 hidden away); these ones are plainly lit. */
export function unshaded(geo: BufferGeometry): BufferGeometry {
  if (!geo.getAttribute('occ')) geo.setAttribute('occ', new BufferAttribute(new Uint8Array(geo.getAttribute('position').count), 1, true));
  return geo;
}

/**
 * Cut long triangles down where the shading (`shut`, at a point facing a way)
 * changes along them, longest side first, and leave them alone where it's
 * even.
 */
function divide(geo: BufferGeometry, longest: number, shut: (x: number, y: number, z: number, nx: number, ny: number, nz: number) => number): BufferGeometry {
  const p = geo.getAttribute('position').array, n = geo.getAttribute('normal').array;
  const col = geo.getAttribute('gCol')?.array, srf = geo.getAttribute('gSurf')?.array;
  const out: number[] = [], from: number[] = [], max = longest * longest;
  let face = 0;
  type V = [number, number, number, number, number, number];
  const mid = (a: V, b: V): V => [(a[0]! + b[0]!) / 2, (a[1]! + b[1]!) / 2, (a[2]! + b[2]!) / 2, (a[3]! + b[3]!) / 2, (a[4]! + b[4]!) / 2, (a[5]! + b[5]!) / 2];
  const d2 = (a: V, b: V): number => (a[0]! - b[0]!) ** 2 + (a[1]! - b[1]!) ** 2 + (a[2]! - b[2]!) ** 2;
  const dark = (v: V): number => shut(v[0], v[1], v[2], v[3], v[4], v[5]);
  const need = (a: V, b: V): boolean => {
    const l = d2(a, b);
    if (l <= max) return false;
    return l > 0.0225 || Math.abs(dark(mid(a, b)) - (dark(a) + dark(b)) / 2) > 34;
  };
  const cut = (a: V, b: V, c: V): void => {
    const ab = d2(a, b), bc = d2(b, c), ca = d2(c, a);
    if (!need(a, b) && !need(b, c) && !need(c, a)) { out.push(...a, ...b, ...c); from.push(face); return; }
    if (ab >= bc && ab >= ca) { const m = mid(a, b); cut(a, m, c); cut(m, b, c); }
    else if (bc >= ca) { const m = mid(b, c); cut(a, b, m); cut(a, m, c); }
    else { const m = mid(c, a); cut(a, b, m); cut(m, b, c); }
  };
  const at = (i: number): V => [p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!, n[i * 3]!, n[i * 3 + 1]!, n[i * 3 + 2]!];
  for (let i = 0; i < p.length / 3; i += 3) {
    face = i;
    cut(at(i), at(i + 1), at(i + 2));
  }
  const count = out.length / 6;
  const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) {
    pos[i * 3 + k] = out[i * 6 + k]!;
    nor[i * 3 + k] = out[i * 6 + 3 + k]!;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('normal', new BufferAttribute(nor, 3));
  // The one skin's look is the same all over a piece, so each new corner takes its old triangle's.
  for (const [name, src] of [['gCol', col], ['gSurf', srf]] as const) {
    if (!src) continue;
    const to = new Uint8Array(count * 4);
    for (let i = 0; i < count; i++) for (let k = 0; k < 4; k++) to[i * 4 + k] = src[from[(i / 3) | 0]! * 4 + k]!;
    g.setAttribute(name, new BufferAttribute(to, 4, true));
  }
  return g;
}

/**
 * Share corners that are the same in every way, so each is worked out once
 * instead of by every triangle that meets there, and put the triangles in
 * order from the butt forward: first person looks along the gun, so what's
 * nearest is drawn first and hides the rest before it's coloured in.
 */
function share(geo: BufferGeometry): BufferGeometry {
  const P = geo.getAttribute('position').array, N = geo.getAttribute('normal').array;
  const O = geo.getAttribute('occ').array, C = geo.getAttribute('gCol')?.array, S = geo.getAttribute('gSurf')?.array;
  const count = P.length / 3;
  // Corners by where they are, then compared in full with the others there.
  const at = new Map<number, number>(); // the newest kept corner at each spot
  const next: number[] = []; // for each kept corner, the one kept before it at the same spot
  const to = new Uint32Array(count), keep: number[] = [];
  const same = (a: number, b: number): boolean => {
    if (Math.abs(O[a]! - O[b]!) > 3) return false;
    for (let k = 0; k < 3; k++) if (Math.abs(N[a * 3 + k]! - N[b * 3 + k]!) > 0.015) return false;
    if (C && S) for (let k = 0; k < 4; k++) if (C[a * 4 + k] !== C[b * 4 + k] || S[a * 4 + k] !== S[b * 4 + k]) return false;
    return true;
  };
  for (let i = 0; i < count; i++) {
    const spot = (near(P[i * 3]!) * 131072 + near(P[i * 3 + 1]!)) * 131072 + near(P[i * 3 + 2]!);
    const newest = at.get(spot);
    let k = newest ?? -1;
    while (k >= 0 && !same(keep[k]!, i)) k = next[k]!;
    if (k < 0) {
      k = keep.length;
      keep.push(i);
      next.push(newest ?? -1);
      at.set(spot, k);
    }
    to[i] = k;
  }
  const g = new BufferGeometry();
  for (const name of Object.keys(geo.attributes)) {
    const a = geo.getAttribute(name) as BufferAttribute;
    const arr = new (a.array.constructor as new (n: number) => Float32Array)(keep.length * a.itemSize);
    for (let i = 0; i < keep.length; i++) for (let k = 0; k < a.itemSize; k++) arr[i * a.itemSize + k] = a.array[keep[i]! * a.itemSize + k]!;
    g.setAttribute(name, new BufferAttribute(arr, a.itemSize, a.normalized));
  }
  const back = (t: number): number => Math.max(P[t * 9 + 2]!, P[t * 9 + 5]!, P[t * 9 + 8]!);
  const order = Array.from({ length: count / 3 }, (_, t) => [back(t), t] as const).sort((a, b) => b[0] - a[0]);
  const index: number[] = [];
  for (const [, t] of order) {
    const a = to[t * 3]!, b = to[t * 3 + 1]!, c = to[t * 3 + 2]!;
    if (a !== b && b !== c && c !== a) index.push(a, b, c);
  }
  g.setIndex(index);
  geo.dispose();
  return g;
}

const CELL = 0.004;
/** Directions looked along from each corner to see how closed in it is: spread evenly over a ball. */
const LOOK: [number, number, number][] = Array.from({ length: 26 }, (_, i) => {
  const y = 1 - (2 * (i + 0.5)) / 26, r = Math.sqrt(1 - y * y), a = i * 2.39996;
  return [Math.cos(a) * r, y, Math.sin(a) * r];
});

/**
 * Bake soft shading into the merged meshes `shaded` (in `root`), from
 * everything in `blockers`: the gun is drawn into a grid of 4 mm cells, and
 * each corner looks out through it.
 */
export function bakeShade(root: Object3D, blockers: Mesh[], shaded: Mesh[], longest = 0.014): void {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const lo = new Vector3(Infinity, Infinity, Infinity), hi = new Vector3(-Infinity, -Infinity, -Infinity);
  const solids = blockers.map((m) => {
    const src = m.geometry.getAttribute('position');
    const p = new Float32Array(src.count * 3);
    const mat = m.matrixWorld.clone().premultiply(inv);
    const v = new Vector3();
    for (let i = 0; i < src.count; i++) {
      v.fromBufferAttribute(src, i).applyMatrix4(mat);
      lo.min(v); hi.max(v);
      v.toArray(p, i * 3);
    }
    return p;
  });
  lo.addScalar(-CELL * 2);
  const nx = Math.ceil((hi.x - lo.x) / CELL) + 3, ny = Math.ceil((hi.y - lo.y) / CELL) + 3, nz = Math.ceil((hi.z - lo.z) / CELL) + 3;
  const full = new Uint8Array(nx * ny * nz);
  for (const p of solids) for (let i = 0; i < p.length; i += 9) {
    const ux = p[i + 3]! - p[i]!, uy = p[i + 4]! - p[i + 1]!, uz = p[i + 5]! - p[i + 2]!;
    const vx = p[i + 6]! - p[i]!, vy = p[i + 7]! - p[i + 1]!, vz = p[i + 8]! - p[i + 2]!;
    const a = Math.max(1, Math.ceil(Math.hypot(ux, uy, uz) / (CELL * 0.8))), b = Math.max(1, Math.ceil(Math.hypot(vx, vy, vz) / (CELL * 0.8)));
    for (let s = 0; s <= a; s++) for (let t = 0; t <= b; t++) {
      const S = s / a, T = t / b;
      if (S + T > 1.0001) break;
      const x = ((p[i]! + ux * S + vx * T - lo.x) / CELL) | 0, y = ((p[i + 1]! + uy * S + vy * T - lo.y) / CELL) | 0, z = ((p[i + 2]! + uz * S + vz * T - lo.z) / CELL) | 0;
      full[x + nx * (y + ny * z)] = 1;
    }
  }
  const nrm = new Vector3(), pos = new Vector3();
  for (const m of shaded) {
    const old = m.geometry;
    const mat = m.matrixWorld.clone().premultiply(inv);
    const seen = new Map<number, number>();
    const shut = (px: number, py: number, pz: number, ax: number, ay: number, az: number): number => {
      const nk = Math.round(ax * 7) * 225 + Math.round(ay * 7) * 15 + Math.round(az * 7) + 2000;
      const key = ((Math.round(px * 5e2) + 1024) * 4194304 + (Math.round(py * 5e2) + 1024) * 2048 + Math.round(pz * 5e2) + 1024) * 4096 + nk;
      const had = seen.get(key);
      if (had !== undefined) return had;
      nrm.set(ax, ay, az).transformDirection(mat);
      pos.set(px, py, pz).applyMatrix4(mat);
      const sx = (pos.x + nrm.x * CELL * 1.7 - lo.x) / CELL, sy = (pos.y + nrm.y * CELL * 1.7 - lo.y) / CELL, sz = (pos.z + nrm.z * CELL * 1.7 - lo.z) / CELL;
      let hid = 0, all = 0;
      for (const [dx, dy, dz] of LOOK) {
        const c = dx * nrm.x + dy * nrm.y + dz * nrm.z;
        if (c < 0.12) continue;
        all += c;
        for (let k = 0; k < 6; k++) {
          const r = 0.4 + k * 1.15;
          const x = (sx + dx * r) | 0, y = (sy + dy * r) | 0, z = (sz + dz * r) | 0;
          if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) break;
          if (full[x + nx * (y + ny * z)]) { hid += c * (1 - k / 8); break; }
        }
      }
      const v = Math.round(255 * Math.min(1, Math.max(0, (hid / all - 0.05) * 1.15)));
      seen.set(key, v);
      return v;
    };
    const g = divide(old.index ? old.toNonIndexed() : old, longest, shut);
    old.dispose();
    const P = g.getAttribute('position').array, N = g.getAttribute('normal').array;
    const occ = new Uint8Array(P.length / 3);
    for (let i = 0; i < occ.length; i++) occ[i] = shut(P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!, N[i * 3]!, N[i * 3 + 1]!, N[i * 3 + 2]!);
    g.setAttribute('occ', new BufferAttribute(occ, 1, true));
    m.geometry = share(g);
  }
}

/** A repeating block of texture: fine speckle in red, blotches in green. */
function grainBlock(): Data3DTexture {
  const N = 64, STEP = 8, K = N / STEP;
  let seed = 7;
  const rnd = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const cells = Float32Array.from({ length: K ** 3 }, rnd), small = Float32Array.from({ length: (N / 2) ** 3 }, rnd);
  const data = new Uint8Array(N ** 3 * 2);
  const s = (t: number): number => t * t * (3 - 2 * t);
  const blotch = (x: number, y: number, z: number, step: number): number => {
    const k = N / step, X = Math.floor(x / step), Y = Math.floor(y / step), Z = Math.floor(z / step);
    const fx = s(x / step - X), fy = s(y / step - Y), fz = s(z / step - Z);
    let v = 0;
    for (let c = 0; c < 8; c++) {
      const a = c & 1, b = (c >> 1) & 1, d = c >> 2;
      v += cells[((X + a) % k) + K * (((Y + b) % k) + K * ((Z + d) % k))]! * (a ? fx : 1 - fx) * (b ? fy : 1 - fy) * (d ? fz : 1 - fz);
    }
    return v;
  };
  for (let z = 0, i = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, i += 2) {
    data[i] = Math.round(255 * (rnd() * 0.5 + small[(x >> 1) + (N / 2) * ((y >> 1) + (N / 2) * (z >> 1))]! * 0.5));
    data[i + 1] = Math.round(255 * (blotch(x, y, z, 16) * 0.6 + blotch(x, y, z, 8) * 0.4));
  }
  const t = new Data3DTexture(data, N, N, N);
  t.format = RGFormat;
  t.type = UnsignedByteType;
  t.wrapS = t.wrapT = t.wrapR = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapNearestFilter;
  t.generateMipmaps = true;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}
export const GRAIN = { value: grainBlock() };
