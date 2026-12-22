import type { CatmullRomCurve3 } from 'three';
import { ROADS } from './layout';
import { roadCurve } from './roadCurve';

/*
 * How the asphalt roads join up, for traffic that drives the whole network:
 * every place a road's end meets another road (a T-junction, or two road ends
 * meeting) is a node, and each road knows the nodes along it. Dirt tracks
 * aren't part of it.
 */

/** A way out of a junction: along `road` from `u` (0–1 of its length), forwards (1) or backwards (−1). */
export interface Exit {
  road: number;
  u: number;
  dir: 1 | -1;
}

/** A junction on a road, `u` along it. */
export interface Link {
  u: number;
  node: number;
}

export interface RoadNet {
  curves: CatmullRomCurve3[];
  lengths: number[];
  /** Ways out of each node. */
  exits: Exit[][];
  /** Each road's junctions, in order along it. */
  links: Link[][];
}

let cache: RoadNet | null = null;

/** Nearest point on a road to (x, z): its fraction along and the distance (sampled every ~1 m). */
function nearest(samples: { x: number; z: number }[], x: number, z: number): { u: number; d: number } {
  let best = 0;
  let bestD = Infinity;
  samples.forEach((p, i) => {
    const d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return { u: best / (samples.length - 1), d: Math.sqrt(bestD) };
}

export function roadNet(): RoadNet {
  if (cache) return cache;
  const curves = ROADS.map((r) => roadCurve(r));
  const lengths = curves.map((c) => c.getLength());
  const samples = curves.map((c, i) => c.getSpacedPoints(Math.ceil(lengths[i]!)).map((p) => ({ x: p.x, z: p.z })));
  const nodes: { x: number; z: number; at: Map<number, number> }[] = [];
  const join = (x: number, z: number, road: number, u: number) => {
    let node = nodes.find((n) => Math.hypot(n.x - x, n.z - z) < 6);
    if (!node) {
      node = { x, z, at: new Map() };
      nodes.push(node);
    }
    if (!node.at.has(road)) node.at.set(road, u);
  };
  ROADS.forEach((a, ai) => {
    if (a.dirt || a.loop || a.apron) return;
    for (const end of [0, 1]) {
      const pts = samples[ai]!;
      const p = pts[end ? pts.length - 1 : 0]!;
      ROADS.forEach((b, bi) => {
        if (bi === ai || b.dirt || b.apron) return;
        const hit = nearest(samples[bi]!, p.x, p.z);
        if (hit.d > b.width / 2 + 2) return;
        join(p.x, p.z, ai, end);
        join(p.x, p.z, bi, hit.u);
      });
    }
  });
  const exits: Exit[][] = nodes.map((n) => {
    const out: Exit[] = [];
    for (const [road, u] of n.at) {
      const loop = !!ROADS[road]!.loop;
      const nearEnd = 4 / lengths[road]!;
      if (loop || u > nearEnd) out.push({ road, u, dir: -1 });
      if (loop || u < 1 - nearEnd) out.push({ road, u, dir: 1 });
    }
    return out;
  });
  const links: Link[][] = ROADS.map(() => []);
  nodes.forEach((n, node) => {
    for (const [road, u] of n.at) links[road]!.push({ u, node });
  });
  for (const l of links) l.sort((a, b) => a.u - b.u);
  cache = { curves, lengths, exits, links };
  return cache;
}
