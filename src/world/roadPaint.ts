import { BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, Mesh, MeshLambertMaterial, SphereGeometry } from 'three';
import type { StaticBuilder } from './builder';
import { weather } from './concrete';
import { LATE } from './drawOrder';
import { ROADS } from './layout';
import { droppedAt, gapTo, inPatch, patchesAt, roadLift, roadShape, sectionAt, type Patch, type Section } from './roadShape';
import { terrainHeight } from './terrain';

/*
 * What's painted on the roads where they meet: the centre lines carried
 * through (longer dashes, as they are by a junction), double broken give-way
 * lines and a triangle for whoever's coming out of a side road, zebras, and
 * the studded slabs in the pavement where people cross. And what stands by
 * them: a give-way sign at each, and beacons at the zebras.
 */

const WHITE = [0.86, 0.86, 0.83] as const;
const BLACK = [0.045, 0.045, 0.048] as const;
/** Studded slabs: buff where you just cross, red at a zebra. */
const BUFF = [0.62, 0.5, 0.27] as const;
const RED = [0.42, 0.13, 0.09] as const;
const KERB = 0.15;

/** The road's surface at a spot, above the ground: a junction's, or `road`'s own. */
function surfaceLift(x: number, z: number, road: number): number {
  for (const p of patchesAt(x, z)) {
    if (x < p.x0 || x > p.x1 || z < p.z0 || z > p.z1) continue;
    const at = inPatch(p, x, z);
    if (at.past < 0.1 && at.f < 0.4) return at.lift;
  }
  return roadLift(road);
}

type XZ = readonly [number, number];

/** Everything painted, in one piece. */
export function paintJunctions(): Mesh {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  let shade = 7;
  /** Four corners in order round, any way about. */
  const quad = (c: readonly [XZ, XZ, XZ, XZ], tint: readonly [number, number, number], lift: (x: number, z: number) => number) => {
    const n = pos.length / 3;
    // Every bit worn a little differently.
    shade = (shade * 16807) % 2147483647;
    const worn = 0.86 + ((shade % 1000) / 1000) * 0.14;
    for (const [x, z] of c) {
      pos.push(x, terrainHeight(x, z) + lift(x, z) + 0.012, z);
      nor.push(0, 1, 0);
      col.push(tint[0] * worn, tint[1] * worn, tint[2] * worn);
    }
    const up = (c[1][0] - c[0][0]) * (c[2][1] - c[0][1]) - (c[1][1] - c[0][1]) * (c[2][0] - c[0][0]) < 0;
    idx.push(...(up ? [n, n + 1, n + 2, n, n + 2, n + 3] : [n, n + 2, n + 1, n, n + 3, n + 2]));
  };
  const off = (s: Section, d: number): XZ => [s.p.x + s.side.x * d, s.p.z + s.side.z * d];

  const { patches, crossings } = roadShape();
  for (const patch of patches) {
    for (const { line, a, b } of patch.lines) {
      const r = ROADS[line.road]!;
      if (r.apron) continue;
      const lift = (x: number, z: number) => surfaceLift(x, z, line.road);
      const mouths = patch.mouths.filter((m) => m.road === line.road);
      const wide = (r.width * 2.2) / 128 / 2;
      const on = patch.mouths.length ? 3.4 : 2;
      const from = line.loop ? a : Math.max(0, a);
      const to = line.loop ? b : Math.min(line.length, b);
      for (let s = Math.floor(from / 5) * 5; s < to; s += 5) {
        for (let k = 0; k < 4; k++) {
          const s0 = Math.max(from, s + (on * k) / 4);
          const s1 = Math.min(to, s + (on * (k + 1)) / 4);
          if (s1 - s0 < 0.05) continue;
          const p = sectionAt(r, s0);
          const q = sectionAt(r, s1);
          // Not out past the give-way line, nor over a zebra.
          if (mouths.some((m) => Math.min(gapTo(patch, m.major, p.p.x, p.p.z), gapTo(patch, m.major, q.p.x, q.p.z)) < 1)) continue;
          if (crossings.some((c) => c.zebra && Math.hypot(c.at.p.x - p.p.x, c.at.p.z - p.p.z) < 2.6)) continue;
          quad([off(p, -wide), off(p, wide), off(q, wide), off(q, -wide)], WHITE, lift);
        }
      }
    }
    for (const m of patch.mouths) giveWay(patch, m, quad);
  }

  for (const c of crossings) {
    const r = ROADS[c.road]!;
    const lift = (x: number, z: number) => surfaceLift(x, z, c.road);
    const tx = -c.at.side.z;
    const tz = c.at.side.x;
    const spot = (across: number, along: number): XZ => [c.at.p.x + c.at.side.x * across + tx * along, c.at.p.z + c.at.side.z * across + tz * along];
    if (c.zebra) {
      // Bars half a metre or so wide, black and white by turns, kerb to kerb.
      const n = Math.max(9, Math.round(r.width / 0.6) | 1);
      const w = (r.width - 0.1) / n;
      for (let i = 0; i < n; i++) {
        const x0 = -r.width / 2 + 0.05 + i * w;
        for (const [y0, y1] of [[-1.3, -0.43], [-0.43, 0.43], [0.43, 1.3]] as const) {
          quad([spot(x0, y0), spot(x0 + w, y0), spot(x0 + w, y1), spot(x0, y1)], i % 2 ? BLACK : WHITE, lift);
        }
      }
      // A broken line to stop at either side, on the half that's coming.
      for (const e of [-1, 1]) for (let i = 0; i < r.width / 2 / 0.75; i++) {
        const x0 = (0.12 + i * 0.75) * e;
        if (Math.abs(x0) + 0.5 > r.width / 2) break;
        quad([spot(x0, 2.1 * e), spot(x0 + 0.5 * e, 2.1 * e), spot(x0 + 0.5 * e, 2.3 * e), spot(x0, 2.3 * e)], WHITE, lift);
      }
    }
    // Studded slabs behind the dropped kerb, each side.
    const reach = c.zebra ? 1.3 : 1.05;
    for (const e of [-1, 1]) {
      for (let i = 0; i < 4; i++) for (let k = 0; k < 2; k++) {
        const y0 = -reach + (i * reach) / 2;
        const x0 = (r.width / 2 + 0.17 + k * 0.4) * e;
        const x1 = (r.width / 2 + 0.56 + k * 0.4) * e;
        quad([spot(x0, y0), spot(x1, y0), spot(x1, y0 + reach / 2 - 0.02), spot(x0, y0 + reach / 2 - 0.02)], c.zebra ? RED : BUFF, (x, z) => {
          const back = Math.max(0, Math.min(1, (Math.abs((x - c.at.p.x) * c.at.side.x + (z - c.at.p.z) * c.at.side.z) - r.width / 2) / c.walk));
          return lift(x, z) + KERB - (KERB - 0.025) * droppedAt(x, z).down * (1 - back);
        });
      }
    }
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  const mesh = new Mesh(geo, weather(new MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }), 'road'));
  mesh.receiveShadow = true;
  mesh.name = 'road paint';
  mesh.renderOrder = LATE.roads;
  return mesh;
}

/** Double broken lines along the main road's kerb line, across the half that's coming out, and the triangle before them. */
function giveWay(patch: Patch, m: Patch['mouths'][number], quad: (c: readonly [XZ, XZ, XZ, XZ], tint: readonly [number, number, number], lift: (x: number, z: number) => number) => void): void {
  const r = ROADS[m.road]!;
  const lift = (x: number, z: number) => surfaceLift(x, z, m.road);
  /** `o` across the coming-out half, at `t` out from the end. */
  const at = (o: number, t: number): XZ => {
    const s = sectionAt(r, m.end + m.away * t);
    return [s.p.x + s.side.x * m.away * o, s.p.z + s.side.z * m.away * o];
  };
  /** How far out it's `gap` clear of the main road's edge. */
  const out = (o: number, gap: number): number => {
    let lo = 0;
    let hi = m.clear + 8;
    for (let k = 0; k < 18; k++) {
      const mid = (lo + hi) / 2;
      const [x, z] = at(o, mid);
      if (gapTo(patch, m.major, x, z) < gap) lo = mid;
      else hi = mid;
    }
    return hi;
  };
  for (let o = 0.12; o < r.width / 2 + 7; o += 0.9) {
    const [x, z] = at(o + 0.6, out(o + 0.6, 0.45));
    if (inPatch(patch, x, z).f > -0.2) break;
    for (const g of [0.2, 0.65]) {
      quad([at(o, out(o, g)), at(o + 0.6, out(o + 0.6, g)), at(o + 0.6, out(o + 0.6, g + 0.2)), at(o, out(o, g + 0.2))], WHITE, lift);
    }
  }
  // The triangle, point towards you, in the middle of the lane: before the crossing if there's room, else behind it.
  const mid = r.width / 4;
  const near = out(mid, 1) + 0.9;
  const t0 = near + 3.4 < m.clear + 0.4 ? near : m.clear + 5.2;
  const w = Math.min(0.62, r.width / 4 - 0.5);
  const bar = (o0: number, a: number, o1: number, b: number) => {
    for (let k = 0; k < 4; k++) {
      const f = k / 4;
      const g = (k + 1) / 4;
      const p = [o0 + (o1 - o0) * f, a + (b - a) * f] as const;
      const q = [o0 + (o1 - o0) * g, a + (b - a) * g] as const;
      quad([at(p[0] - 0.08, p[1]), at(p[0] + 0.08, p[1]), at(q[0] + 0.08, q[1]), at(q[0] - 0.08, q[1])], WHITE, lift);
    }
  };
  bar(mid - w, t0, mid, t0 + 3);
  bar(mid + w, t0, mid, t0 + 3);
  quad([at(mid - w - 0.08, t0), at(mid + w + 0.08, t0), at(mid + w + 0.08, t0 - 0.24), at(mid - w - 0.08, t0 - 0.24)], WHITE, lift);
}

/** Give-way signs and zebra beacons. */
export function buildRoadSigns(b: StaticBuilder): void {
  const nc = { collide: false };
  const { patches, crossings } = roadShape();
  /** A round or three-sided piece, `y` up the post and `z` in front of it. */
  const put = (geo: BufferGeometry, y: number, z: number, hex: number) => {
    const at = geo.getAttribute('position');
    const nor = geo.getAttribute('normal');
    const o = b.toWorld(0, 0, 0);
    const c = new Color(hex);
    const col = new Float32Array(at.count * 3);
    for (let i = 0; i < at.count; i++) {
      const p = b.toWorld(at.getX(i), at.getY(i) + y, at.getZ(i) + z);
      const n = b.toWorld(nor.getX(i), nor.getY(i), nor.getZ(i)).sub(o);
      at.setXYZ(i, p.x, p.y, p.z);
      nor.setXYZ(i, n.x, n.y, n.z);
      c.toArray(col, i * 3);
    }
    geo.setAttribute('color', new Float32BufferAttribute(col, 3));
    b.raw(geo);
  };
  const stand = (road: number, s: number, across: number, away: 1 | -1) => {
    const sec = sectionAt(ROADS[road]!, s);
    const x = sec.p.x + sec.side.x * across;
    const z = sec.p.z + sec.side.z * across;
    // Facing whoever's coming down the side road: local −Z points out along it.
    const dx = sec.side.z * away;
    const dz = -sec.side.x * away;
    b.setFrame(x, terrainHeight(x, z) + surfaceLift(sec.p.x, sec.p.z, road) + KERB, z, (Math.atan2(dx, -dz) * 180) / Math.PI);
  };
  for (const c of crossings) {
    if (!c.zebra) continue;
    for (const e of [-1, 1]) {
      stand(c.road, c.at.along - 1.75 * e, (c.half + 0.4) * e, c.away);
      for (let i = 0; i < 6; i++) b.box(0, 0.22 + i * 0.42, 0, 0.1, 0.42, 0.1, i % 2 ? 0xf2f2ee : 0x1c1d1f, nc);
      b.cylinder(0, 0, 0, 0.06, 2.6, 0x1c1d1f);
      b.box(0, 2.62, 0, 0.16, 0.12, 0.16, 0x1c1d1f, nc);
      put(new SphereGeometry(0.19, 14, 10), 2.86, 0, 0xff9a1c);
    }
  }
  for (const p of patches) for (const m of p.mouths) {
    const r = ROADS[m.road]!;
    const walk = crossings.find((c) => c.road === m.road && c.away === m.away)!.walk;
    // On the left as you come up to it, just past where people cross.
    stand(m.road, m.end + m.away * (m.clear + 4.4), (r.width / 2 + walk - 0.3) * m.away, m.away);
    b.cylinder(0, 0, 0, 0.045, 2.75, 0x8d9296);
    // Three-sided 'drums' lying on their side, point down.
    const tri = (r2: number) => new CylinderGeometry(r2, r2, 0.03, 3).rotateX(Math.PI / 2).rotateZ(Math.PI);
    put(tri(0.45), 2.5, -0.062, 0xc4161c);
    put(tri(0.29), 2.5, -0.072, 0xf4f4f0);
    b.box(0, 2.56, -0.089, 0.26, 0.05, 0.004, 0x18191b, nc);
    b.box(0, 2.49, -0.089, 0.15, 0.04, 0.004, 0x18191b, nc);
  }
}
