import { Vector3 } from 'three';
import { CROSSINGS, pavementWidth, ROADS, type Road } from './layout';
import { roadCurve } from './roadCurve';

/*
 * The shape of the roads on the map, seen from above. Along a road it's just a
 * ribbon; where roads meet, the ribbons stop and a junction takes over: one
 * piece of tarmac in the shape of all of them joined up, with its corners
 * rounded off, a kerb all the way round it and the pavements carried round
 * behind the kerb. Everything here is flat (x, z); roads.ts lays it on the
 * ground, and terrain.ts keeps the ground from poking through it.
 */

/** Distance between cross-sections along a road (m). Half the terrain cell, so roads hug the ground. */
const STEP = 2.5;
/** Height of the first road above the terrain, so it never flickers into the ground, and what each one after adds. */
const LIFT = 0.1;
export const roadLift = (road: number): number => LIFT + road * 0.01;
/** Radius of a junction's corners (m): a car's, and where the bus turns. */
const CORNER = 4.6;
const BUS_CORNER = 8;
/** Pavement round the flares, which have none of their own (m). */
const APRON_WALK = 2.2;

/** Evenly spaced centreline samples with their sideways unit vectors. */
export interface Section {
  p: Vector3;
  side: Vector3;
  along: number;
}

const sectionCache = new Map<Road, Section[]>();
export function sections(road: Road): Section[] {
  const had = sectionCache.get(road);
  if (had) return had;
  const curve = roadCurve(road);
  const n = Math.max(2, Math.ceil(curve.getLength() / STEP));
  const pts = curve.getSpacedPoints(n);
  let along = 0;
  const out = pts.map((p, i) => {
    const prev = pts[road.loop && i === 0 ? n - 1 : Math.max(0, i - 1)] ?? p;
    const next = pts[road.loop && i === n ? 1 : Math.min(n, i + 1)] ?? p;
    const dir = new Vector3().subVectors(next, prev).setY(0).normalize();
    if (i > 0) along += p.distanceTo(pts[i - 1] ?? p);
    return { p, side: new Vector3(-dir.z, 0, dir.x), along };
  });
  sectionCache.set(road, out);
  return out;
}

/** The cross-section `s` metres along a road (round and round, on a loop). */
export function sectionAt(road: Road, s: number): Section {
  const secs = sections(road);
  const L = secs[secs.length - 1]!.along;
  const at = road.loop ? ((s % L) + L) % L : Math.max(0, Math.min(L, s));
  let i = Math.min(secs.length - 2, Math.floor((at / L) * (secs.length - 1)));
  while (i > 0 && secs[i]!.along > at) i--;
  while (i < secs.length - 2 && secs[i + 1]!.along < at) i++;
  const a = secs[i]!;
  const b = secs[i + 1]!;
  const t = (at - a.along) / (b.along - a.along || 1);
  return { p: new Vector3().lerpVectors(a.p, b.p, t), side: new Vector3().lerpVectors(a.side, b.side, t).normalize(), along: s };
}

/** Cross-sections from `from` to `to` along a road, its own ones and one exactly at each end. */
export function stretch(road: Road, from: number, to: number): Section[] {
  const secs = sections(road);
  const L = secs[secs.length - 1]!.along;
  const out = [sectionAt(road, from)];
  for (const lap of road.loop ? [-1, 0, 1] : [0]) {
    for (let i = lap && road.loop ? 1 : 0; i < secs.length; i++) {
      const s = secs[i]!.along + lap * L;
      if (s > from + 0.3 && s < to - 0.3) out.push({ ...secs[i]!, along: s });
    }
  }
  out.push(sectionAt(road, to));
  return out;
}

/** A road as something to measure from. */
interface Line {
  road: number;
  secs: Section[];
  half: number;
  walk: number;
  loop: boolean;
  length: number;
  box: [number, number, number, number];
}

/** How far a spot is outside a road's edge (m, less than 0 on it), which way that is, and how far along the road. */
interface Near {
  f: number;
  gx: number;
  gz: number;
  s: number;
}

function measure(line: Line, x: number, z: number, out: Near, from = 0, to = line.secs.length - 1): Near {
  let best = Infinity;
  for (let i = from; i < to; i++) {
    const a = line.secs[i]!;
    const b = line.secs[i + 1]!;
    const dx = b.p.x - a.p.x;
    const dz = b.p.z - a.p.z;
    const t = Math.max(0, Math.min(1, ((x - a.p.x) * dx + (z - a.p.z) * dz) / (dx * dx + dz * dz || 1)));
    const ox = x - a.p.x - t * dx;
    const oz = z - a.p.z - t * dz;
    const d2 = ox * ox + oz * oz;
    if (d2 >= best) continue;
    best = d2;
    out.gx = ox;
    out.gz = oz;
    out.s = a.along + t * (b.along - a.along);
  }
  const d = Math.sqrt(best);
  out.f = d - line.half;
  out.gx /= d || 1;
  out.gz /= d || 1;
  return out;
}

/** A point on the kerb round a junction. */
export interface KerbPoint {
  x: number;
  z: number;
  /** Which way the pavement is from here, and how wide it is. */
  nx: number;
  nz: number;
  walk: number;
  /** How far round the kerb (m), and the road's height above the ground here. */
  along: number;
  lift: number;
}

/** A road that ends at a junction, and has to give way there. */
export interface Mouth {
  road: number;
  /** The road that carries on past. */
  major: number;
  /** Where it ends, +1 or −1 for which way `along` runs away from the junction, and how far from the end its corners are done with. */
  end: number;
  away: 1 | -1;
  clear: number;
}

/** One junction, or a few that run into each other. */
export interface Patch {
  lines: { line: Line; from: number; to: number; a: number; b: number }[];
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  kerbs: KerbPoint[][];
  mouths: Mouth[];
}

/** What's at a spot in a junction: outside the tarmac by `f` m (its corners rounded), at a road height, with a pavement so wide. */
export interface Spot {
  f: number;
  lift: number;
  walk: number;
  /** How far past where the junction hands over to the plain road (m, less than 0 inside it). */
  past: number;
}

const near: Near = { f: 0, gx: 0, gz: 0, s: 0 };
const spot: Spot = { f: 0, lift: 0, walk: 0, past: 0 };
const BUS_ROADS = new Set([13, 5, 7, 1, 21, 22]);

/** (The answer is reused: read it before asking again.) */
export function inPatch(patch: Patch, x: number, z: number): Spot {
  let f = Infinity;
  let gx = 0;
  let gz = 0;
  let from = 0;
  let nearest = Infinity;
  let lift = 0;
  let walk = 0;
  let sum = 0;
  for (const { line, from: i0, to: i1, a, b } of patch.lines) {
    measure(line, x, z, near, i0, i1);
    const w = Math.exp(-Math.max(-2, near.f) * 1.4);
    sum += w;
    lift += w * roadLift(line.road);
    walk += w * line.walk;
    if (near.f < nearest) {
      nearest = near.f;
      let past = Math.max(a - near.s, near.s - b);
      if (line.loop) for (const lap of [-line.length, line.length]) past = Math.min(past, Math.max(a - near.s - lap, near.s + lap - b));
      spot.past = past;
    }
    if (f === Infinity) {
      f = near.f;
      gx = near.gx;
      gz = near.gz;
      from = line.road;
      continue;
    }
    // Round off the corner between them, unless they're only running on from (or beside) each other.
    const dot = gx * near.gx + gz * near.gz;
    const round = (BUS_ROADS.has(from) && BUS_ROADS.has(line.road) ? BUS_CORNER : CORNER) * Math.max(0, Math.min(1, (0.9 - dot) / 0.3));
    const p = Math.max(0, round - f);
    const q = Math.max(0, round - near.f);
    const joined = Math.max(round, Math.min(f, near.f)) - Math.hypot(p, q);
    if (p > 0 && q > 0) {
      const len = Math.hypot(p, q);
      gx = (gx * p + near.gx * q) / len;
      gz = (gz * p + near.gz * q) / len;
      const n = Math.hypot(gx, gz) || 1;
      gx /= n;
      gz /= n;
      f = joined;
    } else if (near.f < f) {
      f = near.f;
      gx = near.gx;
      gz = near.gz;
    }
    if (near.f <= f + 0.01) from = line.road;
  }
  spot.f = f;
  spot.lift = lift / sum;
  spot.walk = walk / sum;
  return spot;
}

/** Where people cross the end of a side road: a zebra, or just dropped kerbs and studded slabs. */
export interface Crossing {
  road: number;
  /** Middle of the road there, how far along it is, and across it. */
  at: Section;
  half: number;
  walk: number;
  zebra: boolean;
  away: 1 | -1;
}
/** The side roads with a zebra: round the city, by the police station and the start, and into the pub's street. */
const ZEBRAS = ['6>5', '7>5', '8>5', '12>5', '17>2', '2>0', '19>0', '13>1', '18>17', '20>19'];

interface Shape {
  patches: Patch[];
  crossings: Crossing[];
  /** Each road's stretches of plain ribbon, from and to (m along it). */
  runs: [number, number][][];
}
let shape: Shape | null = null;

/** Every junction, and the plain road left between them. */
export function roadShape(): Shape {
  return (shape ??= workOut());
}

function workOut(): Shape {
  const lines: Line[] = ROADS.map((r, road) => {
    const secs = sections(r);
    const xs = secs.map((q) => q.p.x);
    const zs = secs.map((q) => q.p.z);
    const box: Line['box'] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    return { road, secs, half: r.width / 2, walk: r.apron ? APRON_WALK : pavementWidth(r), loop: !!r.loop, length: secs[secs.length - 1]!.along, box };
  });
  const tarmac = lines.filter((l) => !ROADS[l.road]!.dirt);

  // A wide road coming out on a narrower one stops short, so its end doesn't bulge out of the far side.
  for (const l of tarmac) {
    if (l.loop || ROADS[l.road]!.apron) continue;
    const pull = [0, l.length].map((s) => {
      const { p } = sectionAt(ROADS[l.road]!, s);
      let by = 0;
      for (const o of tarmac) if (o !== l && !ROADS[o.road]!.apron && measure(o, p.x, p.z, near).f + o.half < 4) by = Math.max(by, l.half - o.half + 0.4);
      return by > 0.6 ? by : 0;
    });
    if (pull[0] || pull[1]) l.secs = stretch(ROADS[l.road]!, pull[0]!, l.length - pull[1]!);
  }

  // Walk each road, marking wherever another one's corners or pavement reach it.
  const HALF = 0.5;
  const cuts: { road: number; a: number; b: number; by: Set<number>; group: number }[] = [];
  for (const l of tarmac) {
    const r = ROADS[l.road]!;
    const n = Math.ceil(l.length / HALF);
    const hit: number[][] = [];
    for (let k = 0; k <= n; k++) {
      const { p, side } = sectionAt(r, Math.min(l.length, k * HALF));
      const by: number[] = [];
      for (const o of tarmac) {
        if (o === l || p.x < o.box[0] - 24 || p.x > o.box[1] + 24 || p.z < o.box[2] - 24 || p.z > o.box[3] + 24) continue;
        const round = BUS_ROADS.has(l.road) && BUS_ROADS.has(o.road) ? BUS_CORNER : CORNER;
        for (const e of [-1, 1]) {
          const kerb = measure(o, p.x + side.x * l.half * e, p.z + side.z * l.half * e, near).f;
          const back = kerb < round + 8 ? measure(o, p.x + side.x * (l.half + l.walk) * e, p.z + side.z * (l.half + l.walk) * e, near).f : Infinity;
          if (kerb < round || back < o.walk + 0.3) {
            by.push(o.road);
            break;
          }
        }
      }
      hit.push(by);
    }
    const own: typeof cuts = [];
    let cur: (typeof cuts)[number] | null = null;
    hit.forEach((by, k) => {
      if (!by.length) return void (cur = null);
      const s = Math.min(l.length, k * HALF);
      if (!cur) own.push((cur = { road: l.road, a: s, b: s, by: new Set(), group: 0 }));
      cur.b = s;
      for (const o of by) cur.by.add(o);
    });
    // Room for the give-way line, the crossing and the dropped kerbs behind it.
    for (const c of own) {
      c.a = l.loop ? c.a - 1 : Math.max(0, c.a - (r.apron ? 0 : 5));
      c.b = l.loop ? c.b + 1 : Math.min(l.length, c.b + (r.apron ? 0 : 5));
    }
    // A scrap of ribbon between two isn't worth having.
    for (let i = 0; i + 1 < own.length; ) {
      if (own[i + 1]!.a - own[i]!.b < 6) {
        own[i]!.b = own[i + 1]!.b;
        for (const o of own[i + 1]!.by) own[i]!.by.add(o);
        own.splice(i + 1, 1);
      } else i++;
    }
    if (l.loop && own.length > 1 && own[0]!.a + l.length - own[own.length - 1]!.b < 6) {
      const last = own.pop()!;
      own[0]!.a = last.a - l.length;
      for (const o of last.by) own[0]!.by.add(o);
    }
    if (!l.loop && own.length) {
      if (own[0]!.a < 4) own[0]!.a = 0;
      if (l.length - own[own.length - 1]!.b < 4) own[own.length - 1]!.b = l.length;
    }
    cuts.push(...own);
  }

  // Cuts that belong to the same junction.
  cuts.forEach((c, i) => (c.group = i));
  const root = (i: number): number => (cuts[i]!.group === i ? i : (cuts[i]!.group = root(cuts[i]!.group)));
  cuts.forEach((c, i) => {
    const mid = sectionAt(ROADS[c.road]!, (c.a + c.b) / 2).p;
    for (const o of c.by) {
      let best = -1;
      let gap = Infinity;
      cuts.forEach((d, j) => {
        if (d.road !== o) return;
        // Nearest approach of the two stretches.
        for (let u = d.a; u <= d.b; u += 2) {
          const q = sectionAt(ROADS[o]!, u).p;
          for (let v = c.a; v <= c.b; v += 2) {
            const p = sectionAt(ROADS[c.road]!, v).p;
            const g = Math.hypot(p.x - q.x, p.z - q.z) + Math.hypot(mid.x - q.x, mid.z - q.z) * 0.001;
            if (g < gap) {
              gap = g;
              best = j;
            }
          }
        }
      });
      if (best >= 0) cuts[root(best)]!.group = root(i);
    }
  });

  const patches: Patch[] = [];
  const groups = new Map<number, typeof cuts>();
  cuts.forEach((c, i) => groups.set(root(i), [...(groups.get(root(i)) ?? []), c]));
  for (const group of groups.values()) {
    const patch: Patch = { lines: [], x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity, kerbs: [], mouths: [] };
    for (const c of group) {
      const line = lines[c.road]!;
      for (let s = c.a; s <= c.b; s += 1) {
        const { p } = sectionAt(ROADS[c.road]!, s);
        const r = line.half + 4;
        patch.x0 = Math.min(patch.x0, p.x - r);
        patch.x1 = Math.max(patch.x1, p.x + r);
        patch.z0 = Math.min(patch.z0, p.z - r);
        patch.z1 = Math.max(patch.z1, p.z + r);
      }
    }
    for (const c of group) {
      const line = lines[c.road]!;
      // Only the bits of the road near enough to matter.
      let i0 = 0;
      let i1 = line.secs.length - 1;
      if (!line.loop) {
        while (i0 < i1 - 1 && line.secs[i0 + 1]!.along < c.a - 12) i0++;
        while (i1 > i0 + 1 && line.secs[i1 - 1]!.along > c.b + 12) i1--;
      }
      patch.lines.push({ line, from: i0, to: i1, a: !line.loop && c.a <= 0 ? -1e3 : c.a, b: !line.loop && c.b >= line.length ? 1e4 : c.b });
    }
    // Tarmac first, flares last, so the roads' own corners are worked out before they're opened up.
    patch.lines.sort((p, q) => Number(!!ROADS[p.line.road]!.apron) - Number(!!ROADS[q.line.road]!.apron) || p.line.road - q.line.road);
    patch.mouths = mouths(patch);
    patch.kerbs = kerbs(patch);
    patches.push(patch);
  }

  const runs: [number, number][][] = ROADS.map((r, i) => {
    const l = lines[i]!;
    if (r.apron) return [];
    if (r.dirt) return [dirtRun(l, patches, tarmac)];
    const own = cuts.filter((c) => c.road === i).sort((p, q) => p.a - q.a);
    if (!own.length) return [[0, l.length]];
    const out: [number, number][] = [];
    if (l.loop) own.forEach((c, k) => out.push([c.b, k + 1 < own.length ? own[k + 1]!.a : own[0]!.a + l.length]));
    else {
      let s = 0;
      for (const c of own) {
        if (c.a - s > 0.5) out.push([s, c.a]);
        s = c.b;
      }
      if (l.length - s > 0.5) out.push([s, l.length]);
    }
    return out;
  });
  const crossings: Crossing[] = patches.flatMap((p) =>
    p.mouths.map((m) => ({
      road: m.road,
      at: sectionAt(ROADS[m.road]!, m.end + m.away * (m.clear + 2.2)),
      half: ROADS[m.road]!.width / 2,
      walk: lines[m.road]!.walk,
      zebra: ZEBRAS.includes(`${m.road}>${m.major}`),
      away: m.away,
    })),
  );
  for (const c of crossings) for (const e of [-1, 1]) {
    drops.push({ x: c.at.p.x + c.at.side.x * c.half * e, z: c.at.p.z + c.at.side.z * c.half * e, half: c.zebra ? 1.5 : 1.2, ease: 0.9 });
  }
  return { patches, runs, crossings };
}

/** How far (x, z) is outside a road's edge (m). */
export function gapTo(patch: Patch, road: number, x: number, z: number): number {
  const l = patch.lines.find((q) => q.line.road === road)!;
  return measure(l.line, x, z, near, l.from, l.to).f;
}

/** A track stops at the back of the pavement it comes out on. */
function dirtRun(l: Line, patches: Patch[], tarmac: Line[]): [number, number] {
  const r = ROADS[l.road]!;
  const covered = (s: number): boolean => {
    const { p } = sectionAt(r, s);
    for (const patch of patches) {
      if (p.x < patch.x0 || p.x > patch.x1 || p.z < patch.z0 || p.z > patch.z1) continue;
      const at = inPatch(patch, p.x, p.z);
      if (at.past < 0 && at.f < at.walk - 0.1) return true;
    }
    return tarmac.some((t) => measure(t, p.x, p.z, near).f < t.walk - 0.1);
  };
  let a = 0;
  let b = l.length;
  while (a < l.length / 2 && covered(a)) a += 0.2;
  while (b > l.length / 2 && covered(b)) b -= 0.2;
  for (const s of [a, b]) {
    if (s < 0.1 || s > l.length - 0.1) continue;
    const { p } = sectionAt(r, s);
    drops.push({ x: p.x, z: p.z, half: r.width / 2 + 0.9, ease: 1.2, right: true });
  }
  return [a, b];
}

/** Which roads end here and give way to one that carries on. */
function mouths(patch: Patch): Mouth[] {
  const ends: { road: number; end: number; away: 1 | -1; x: number; z: number; dx: number; dz: number; paired: boolean }[] = [];
  for (const { line, a, b } of patch.lines) {
    const r = ROADS[line.road]!;
    if (r.apron || line.loop) continue;
    for (const [s, away, here] of [[0, 1, a <= 0], [line.length, -1, b >= line.length]] as const) {
      if (!here) continue;
      const p = sectionAt(r, s).p;
      const q = sectionAt(r, s + away * 8).p;
      const n = Math.hypot(q.x - p.x, q.z - p.z);
      ends.push({ road: line.road, end: s, away, x: p.x, z: p.z, dx: (q.x - p.x) / n, dz: (q.z - p.z) / n, paired: false });
    }
  }
  // Two ends that meet head on are one road carrying on.
  const pairs = ends.flatMap((p, i) => ends.slice(i + 1).map((q) => ({ p, q, gap: Math.hypot(p.x - q.x, p.z - q.z), dot: p.dx * q.dx + p.dz * q.dz })));
  for (const { p, q, gap, dot } of pairs.sort((m, n) => m.dot - n.dot)) if (gap < 4 && dot < -0.6 && !p.paired && !q.paired) p.paired = q.paired = true;
  const out: Mouth[] = [];
  for (const e of ends) {
    if (e.paired) continue;
    let major = -1;
    let best = Infinity;
    for (const { line, from, to } of patch.lines) {
      if (line.road === e.road || ROADS[line.road]!.apron) continue;
      const d = measure(line, e.x, e.z, near, from, to).f + line.half;
      if (d < best) {
        best = d;
        major = line.road;
      }
    }
    // Just a road ending on its own.
    if (major < 0 || best > 6) continue;
    const own = patch.lines.find((l) => l.line.road === e.road)!;
    out.push({ road: e.road, major, end: e.end, away: e.away, clear: (e.away > 0 ? own.b - e.end : e.end - own.a) - 5 });
  }
  return out;
}

/** Follow the edge of the tarmac round, from where one road hands over to where the next does. */
function kerbs(patch: Patch): KerbPoint[][] {
  const G = 1;
  const nx = Math.ceil((patch.x1 - patch.x0) / G);
  const nz = Math.ceil((patch.z1 - patch.z0) / G);
  const f = new Float64Array((nx + 1) * (nz + 1));
  const past = new Float64Array(f.length);
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const at = inPatch(patch, patch.x0 + i * G, patch.z0 + j * G);
    f[j * (nx + 1) + i] = at.f || 1e-9;
    past[j * (nx + 1) + i] = at.past;
  }
  // Where the edge crosses each side of the squares, and which crossings join up.
  const joins = new Map<number, number[]>();
  const where = new Map<number, [number, number]>();
  const cross = (i: number, j: number, down: boolean): number | null => {
    const a = f[j * (nx + 1) + i]!;
    const b = f[(down ? j + 1 : j) * (nx + 1) + (down ? i : i + 1)]!;
    if (a > 0 === b > 0) return null;
    const id = (j * (nx + 1) + i) * 2 + (down ? 1 : 0);
    const t = a / (a - b);
    if (!where.has(id)) where.set(id, [patch.x0 + (i + (down ? 0 : t)) * G, patch.z0 + (j + (down ? t : 0)) * G]);
    return id;
  };
  const link = (p: number, q: number) => {
    joins.set(p, [...(joins.get(p) ?? []), q]);
    joins.set(q, [...(joins.get(q) ?? []), p]);
  };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    if (past[j * (nx + 1) + i]! > 2.5) continue;
    const on = [cross(i, j, false), cross(i + 1, j, true), cross(i, j + 1, false), cross(i, j, true)].filter((v): v is number => v !== null);
    if (on.length === 2) link(on[0]!, on[1]!);
    else if (on.length === 4) {
      link(on[0]!, on[1]!);
      link(on[2]!, on[3]!);
    }
  }
  const used = new Set<number>();
  const chains: [number, number][][] = [];
  const starts = [...joins.keys()].sort((p, q) => joins.get(p)!.length - joins.get(q)!.length);
  for (const s of starts) {
    if (used.has(s)) continue;
    const chain: [number, number][] = [];
    for (let at: number | undefined = s; at !== undefined; at = joins.get(at)!.find((n) => !used.has(n))) {
      used.add(at);
      chain.push(where.get(at)!);
    }
    chains.push(chain);
  }

  // The ends each kerb has to meet: both sides of every road where it hands over.
  const gates: { x: number; z: number; nx: number; nz: number; line: Line }[] = [];
  for (const { line, a, b } of patch.lines) {
    if (ROADS[line.road]!.apron) continue;
    for (const s of [a, b]) {
      if (!line.loop && (s <= 0 || s >= line.length)) continue;
      const { p, side } = sectionAt(ROADS[line.road]!, s);
      for (const e of [-1, 1]) gates.push({ x: p.x + side.x * line.half * e, z: p.z + side.z * line.half * e, nx: side.x * e, nz: side.z * e, line });
    }
  }

  const out: KerbPoint[][] = [];
  const slope = (x: number, z: number): [number, number] => {
    const e = 0.05;
    const gx = inPatch(patch, x + e, z).f - inPatch(patch, x - e, z).f;
    const gz = inPatch(patch, x, z + e).f - inPatch(patch, x, z - e).f;
    const n = Math.hypot(gx, gz) || 1;
    return [gx / n, gz / n];
  };
  const pieces: [number, number][][] = [];
  for (const chain of chains) {
    // Onto the edge exactly, leaving out what's past the hand-over (keeping any stretch between two).
    const parts: [number, number][][] = [[]];
    for (const [cx, cz] of chain) {
      let [x, z] = [cx, cz];
      for (let k = 0; k < 2; k++) {
        const [gx, gz] = slope(x, z);
        const d = inPatch(patch, x, z).f;
        x -= gx * d;
        z -= gz * d;
      }
      if (inPatch(patch, x, z).past > -0.25) {
        if (parts[parts.length - 1]!.length) parts.push([]);
        continue;
      }
      parts[parts.length - 1]!.push([x, z]);
    }
    pieces.push(...parts.filter((part) => part.length > 2));
  }
  const gate = (p: [number, number]) => gates.map((g) => ({ g, d: Math.hypot(g.x - p[0], g.z - p[1]) })).sort((m, n) => m.d - n.d)[0];
  // Where the edges of two roads swap over it can come out in bits: put them back together.
  for (let i = 0; i < pieces.length; i++) {
    for (let j = i + 1; j < pieces.length; j++) {
      for (const [ri, rj] of [[false, false], [false, true], [true, false], [true, true]] as const) {
        const p = ri ? [...pieces[i]!].reverse() : pieces[i]!;
        const q = rj ? [...pieces[j]!].reverse() : pieces[j]!;
        const a = p[p.length - 1]!;
        const b = q[0]!;
        if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 3.5 || (gate(a)?.d ?? 9) < 1.5 || (gate(b)?.d ?? 9) < 1.5) continue;
        pieces[i] = [...p.slice(0, -1), ...q.slice(1)];
        pieces.splice(j, 1);
        j = i;
        break;
      }
    }
  }
  {
    for (const part of pieces) {
      const first = gate(part[0]!);
      const last = gate(part[part.length - 1]!);
      const pts: { x: number; z: number; g?: (typeof gates)[number] }[] = part.map(([x, z]) => ({ x, z }));
      if (first && first.d < 3) pts.unshift({ x: first.g.x, z: first.g.z, g: first.g });
      if (last && last.d < 3) pts.push({ x: last.g.x, z: last.g.z, g: last.g });
      // Even it out: a point about every metre, always one at each end.
      const even: typeof pts = [pts[0]!];
      for (let k = 1; k < pts.length; k++) {
        const p = pts[k]!;
        const q = even[even.length - 1]!;
        const d = Math.hypot(p.x - q.x, p.z - q.z);
        if (k === pts.length - 1) {
          if (d < 0.45 && even.length > 1) even.pop();
          even.push(p);
        } else if (d > 0.75) even.push(p);
      }
      // Take the last kinks out where two edges meet.
      for (let pass = 0; pass < 14; pass++) {
        const was = even.map((p) => [p.x, p.z] as const);
        for (let k = 1; k < even.length - 1; k++) {
          even[k]!.x = was[k]![0] * 0.5 + (was[k - 1]![0] + was[k + 1]![0]) * 0.25;
          even[k]!.z = was[k]![1] * 0.5 + (was[k - 1]![1] + was[k + 1]![1]) * 0.25;
        }
      }
      // That pulls a corner's kerb in off the tarmac, and grass comes up in the gap: back to within a whisker of its edge.
      for (let pass = 0; pass < 2; pass++) for (let k = 1; k < even.length - 1; k++) {
        const e = even[k]!;
        const d = inPatch(patch, e.x, e.z).f;
        const off = d - Math.max(-0.08, Math.min(0.12, d));
        if (!off) continue;
        const [gx, gz] = slope(e.x, e.z);
        e.x -= gx * off;
        e.z -= gz * off;
      }
      // Which side of the line the pavement is on, by what most of it says.
      let vote = 0;
      for (let k = 1; k < even.length - 1; k++) {
        const [gx, gz] = slope(even[k]!.x, even[k]!.z);
        vote += (even[k + 1]!.z - even[k - 1]!.z) * gx - (even[k + 1]!.x - even[k - 1]!.x) * gz;
      }
      let along = 0;
      out.push(even.map((p, k) => {
        if (k) along += Math.hypot(p.x - even[k - 1]!.x, p.z - even[k - 1]!.z);
        const at = inPatch(patch, p.x, p.z);
        const lift = p.g ? roadLift(p.g.line.road) : at.lift;
        const walk = p.g ? p.g.line.walk : at.walk;
        // Square to the kerb's own line, on the side away from the road.
        let [nx, nz] = p.g ? [p.g.nx, p.g.nz] : slope(p.x, p.z);
        if (!p.g && k > 0 && k < even.length - 1) {
          const tx = even[k + 1]!.x - even[k - 1]!.x;
          const tz = even[k + 1]!.z - even[k - 1]!.z;
          const n = (Math.hypot(tx, tz) || 1) * (vote < 0 ? -1 : 1);
          nx = tz / n;
          nz = -tx / n;
        }
        return { x: p.x, z: p.z, nx, nz, walk, along, lift };
      }));
    }
  }
  return out;
}

/** Which junctions are near a spot, by 8 m squares. */
let byCell: Map<number, Patch[]> | null = null;
const CELL = 8;
const none: Patch[] = [];
export function patchesAt(x: number, z: number): Patch[] {
  if (!byCell) {
    byCell = new Map();
    for (const p of roadShape().patches) {
      for (let i = Math.floor(p.x0 / CELL); i <= Math.floor(p.x1 / CELL); i++) for (let j = Math.floor(p.z0 / CELL); j <= Math.floor(p.z1 / CELL); j++) {
        const k = (i + 500) * 1000 + j + 500;
        byCell.set(k, [...(byCell.get(k) ?? []), p]);
      }
    }
  }
  return byCell.get((Math.floor(x / CELL) + 500) * 1000 + Math.floor(z / CELL) + 500) ?? none;
}

/** Places the kerb is let down: at a drive or a crossing (to a lip, level again at the back), or a track (`right` down, front to back). */
export interface Drop {
  x: number;
  z: number;
  half: number;
  /** Eased back up over this much either side (m). */
  ease: number;
  right?: boolean;
}
export const drops: Drop[] = CROSSINGS.map((c) => ({ ...c, ease: 1.6 }));

/** How far down the kerb is at (x, z), 0–1, and whether it's down all the way to the back of the pavement. */
export function droppedAt(x: number, z: number): { down: number; right: boolean } {
  for (const c of drops) {
    const d = Math.hypot(x - c.x, z - c.z);
    const reach = c.half + c.ease + (c.right ? 3 : 0);
    if (d < reach) return { down: Math.min(1, Math.max(0, (c.half + c.ease - d) / c.ease)), right: !!c.right };
  }
  return { down: 0, right: false };
}
