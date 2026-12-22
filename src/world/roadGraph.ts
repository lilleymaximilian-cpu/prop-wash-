import { ROADS } from './layout';

/** A junction or bend on the road network, with the roads leading off it. */
export interface RoadNode {
  x: number;
  z: number;
  next: number[];
}

/** Points closer than this (m) are the same junction. */
const MERGE = 3;
/** A road that ends within this distance (m) of another road's side joins it there. */
const JOIN = 8;

/**
 * The road network as a graph, for the getaway car to drive: every road's
 * points become nodes, linked along the road. Roads that meet at a shared
 * point share a node; a road that ends partway along another (a T-junction)
 * gets a new node spliced into the other road there.
 */
export function buildRoadGraph(): RoadNode[] {
  // Each road as a list of points, T-junction points spliced in first. Dirt
  // tracks are left out: they're narrow and run between trees.
  const lines = ROADS.filter((r) => !r.dirt && !r.apron).map((r) => ({ pts: r.points.map(([x, z]) => ({ x, z })), loop: r.loop === true }));
  for (const [i, line] of lines.entries()) {
    if (line.loop) continue;
    for (const end of [line.pts[0]!, line.pts[line.pts.length - 1]!]) {
      for (const [j, other] of lines.entries()) {
        if (i === j) continue;
        if (other.pts.some((p) => Math.hypot(p.x - end.x, p.z - end.z) < MERGE)) continue;
        const segs = other.loop ? other.pts.length : other.pts.length - 1;
        for (let k = 0; k < segs; k++) {
          const a = other.pts[k]!;
          const b = other.pts[(k + 1) % other.pts.length]!;
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const t = ((end.x - a.x) * dx + (end.z - a.z) * dz) / (dx * dx + dz * dz);
          if (t <= 0.05 || t >= 0.95) continue;
          if (Math.hypot(a.x + dx * t - end.x, a.z + dz * t - end.z) > JOIN) continue;
          other.pts.splice(k + 1, 0, { x: end.x, z: end.z });
          break;
        }
      }
    }
  }

  const nodes: RoadNode[] = [];
  const nodeAt = (x: number, z: number): number => {
    const found = nodes.findIndex((n) => Math.hypot(n.x - x, n.z - z) < MERGE);
    if (found >= 0) return found;
    nodes.push({ x, z, next: [] });
    return nodes.length - 1;
  };
  const link = (a: number, b: number) => {
    if (a === b) return;
    if (!nodes[a]!.next.includes(b)) nodes[a]!.next.push(b);
    if (!nodes[b]!.next.includes(a)) nodes[b]!.next.push(a);
  };
  for (const line of lines) {
    const ids = line.pts.map((p) => nodeAt(p.x, p.z));
    for (let k = 1; k < ids.length; k++) link(ids[k - 1]!, ids[k]!);
    if (line.loop) link(ids[ids.length - 1]!, ids[0]!);
  }
  return nodes;
}

/** The node nearest (x, z). */
export function nearestNode(nodes: RoadNode[], x: number, z: number): number {
  let best = 0;
  let bestD = Infinity;
  nodes.forEach((n, i) => {
    const d = (n.x - x) ** 2 + (n.z - z) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}
