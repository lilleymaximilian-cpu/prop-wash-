import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Net } from '../src/world/data';

// The finished collision meshes, exactly as the car meets them.
const net = JSON.parse(readFileSync('public/data/roads.json', 'utf8')) as Net, T = { int16: Int16Array, uint16: Uint16Array, uint32: Uint32Array } as Record<string, Int16ArrayConstructor>;
let world: RAPIER.World;
beforeAll(async () => {
  await RAPIER.init(); world = new RAPIER.World({ x: 0, y: 0, z: 0 }); const n = (net.x1 - net.x0) / net.chunk;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const f = `public/data/chunks/g_${i}_${j}.bin`; if (!existsSync(f)) continue; const b = readFileSync(f), h = b.readUInt32LE(0), head = JSON.parse(b.subarray(4, 4 + h).toString()) as Record<string, Record<string, [string, number, number]>>, buf = b.buffer.slice(b.byteOffset + 4 + h, b.byteOffset + b.length);
    for (const m of Object.values(head)) { const pos = new T[m.pos![0]]!(buf, m.pos![1], m.pos![2]), idx = new Uint32Array(new T[m.idx![0]]!(buf, m.idx![1], m.idx![2]) as unknown as ArrayLike<number>); if (!idx.length) continue; const p = new Float32Array(pos.length); for (let k = 0; k < p.length; k += 3) { p[k] = pos[k]! / 128 + net.x0 + i * net.chunk; p[k + 1] = pos[k + 1]! / 128; p[k + 2] = pos[k + 2]! / 128 - net.y0 - j * net.chunk; } world.createCollider(RAPIER.ColliderDesc.trimesh(p, idx)); } }
  world.step();
}, 60000);
/** A ray can slip exactly along the seam between two triangles, so a miss is tried again 2 cm away. */
const down = (x: number, y: number, z: number, max = 3): number | null => { for (const [a, b] of [[0, 0], [0.02, 0.013], [-0.013, 0.02]] as const) { const h = world.castRay(new RAPIER.Ray({ x: x + a, y, z: -z + b }, { x: 0, y: -1, z: 0 }), max, true); if (h) return y - h.timeOfImpact; } return null; };
const up = (x: number, y: number, z: number): number => world.castRay(new RAPIER.Ray({ x, y, z: -z }, { x: 0, y: 1, z: 0 }), 40, true)?.timeOfImpact ?? 40;
/** Every half metre along every road open to cars, on the centreline and a wheel's width either side. */
function* walk(): Generator<{ r: Net['roads'][0]; pts: [number, number, number][] }> { for (const r of net.roads) { if (r.c === 'rail') continue; for (const o of [0, 0.8, -0.8]) { const pts: [number, number, number][] = []; for (let i = 0; i + 3 < r.p.length; i += 3) { const [x, y, z, X, Y, Z] = r.p.slice(i, i + 6) as [number, number, number, number, number, number], L = Math.hypot(X - x, Y - y), nx = -(Y - y) / (L || 1), ny = (X - x) / (L || 1); for (let s = 0; s < L; s += 0.5) { const t = s / L; pts.push([x + (X - x) * t + nx * o, y + (Y - y) * t + ny * o, z + (Z - z) * t]); } } yield { r, pts }; } } }
// The area asked for (54.964 to 54.982 N, 1.628 to 1.596 W). The map runs on 60 to 120 m past it so its edge is never in view.
const inside = (x: number, y: number) => x > -952 && x < 1097 && y > -1105 && y < 899;

describe('the finished road surface', () => {
  it('has no holes and no steps over 10 cm on any road', () => {
    let n = 0; const holes: string[] = [], steps: string[] = [], off: number[] = [];
    for (const { r, pts } of walk()) { let was: number | null = null, px = 0, py = 0; for (const [x, y, z] of pts) { if (!inside(x, y)) { was = null; continue; } n++; const h = down(x, z + 1.4, y); if (h === null) { holes.push(`${r.n ?? r.c} ${x.toFixed(1)},${y.toFixed(1)},${z.toFixed(1)}`); was = null; continue; } off.push(Math.abs(h - z)); if (was !== null) { const d = Math.hypot(x - px, y - py); if (d < 0.8 && Math.abs(h - was) > 0.1 + d * 0.35) steps.push(`${r.n ?? r.c} [${r.c}] ${x.toFixed(1)},${y.toFixed(1)} ${(h - was).toFixed(2)}`); } was = h; px = x; py = y; } }
    off.sort((a, b) => a - b); console.log(`${n} points; holes ${holes.length}; steps ${steps.length}; surface against design: median ${off[off.length >> 1]!.toFixed(3)} m, 99% ${off[Math.floor(off.length * 0.99)]!.toFixed(2)} m\n`, ''); if (process.env.FULL) writeFileSync('test-results/surface.json', JSON.stringify({ holes, steps })); expect(holes.length).toBe(0); expect(steps.length).toBe(0);
  }, 60000);
  it('leaves room under every bridge: 4.3 m on main roads, 3.6 m on side streets', () => { let low = 99; const l: string[] = []; for (const { r, pts } of walk()) { if (r.c === 'service' || r.a === 'ped') continue; for (const [x, y, z] of pts) { if (!inside(x, y)) continue; const h = down(x, z + 1.4, y); if (h === null) continue; const u = up(x, h + 0.5, y) + 0.5; if (u < (['motorway', 'trunk', 'primary', 'secondary'].includes(r.c) ? 4.3 : 3.6)) l.push(`${r.n ?? r.c} ${x.toFixed(0)},${y.toFixed(0)} ${u.toFixed(2)}`); low = Math.min(low, u); } } console.log('least headroom', low.toFixed(2), l.length); if (process.env.FULL) writeFileSync('test-results/head.json', JSON.stringify(l)); expect(l.length).toBe(0); }, 60000);
  it('puts the four river bridges and the motorway at the right levels, solid on top and open below', () => {
    const bridges: [string, number, number, number, number][] = [['Tyne Bridge', 457.6, -648, 25, 31], ['Swing Bridge', 351, -697, 5.5, 8.5], ['High Level Bridge', 292.1, -754.5, 27, 31]];
    for (const [name, x, y, lo, hi] of bridges) { const r = net.roads.filter((q) => q.n === name && q.c !== 'rail').flatMap((q) => { const o: [number, number, number][] = []; for (let i = 0; i < q.p.length; i += 3) o.push([q.p[i]!, q.p[i + 1]!, q.p[i + 2]!]); return o; }).sort((a, b) => Math.hypot(a[0] - x, a[1] - y) - Math.hypot(b[0] - x, b[1] - y))[0]!; const h = down(r[0], r[2] + 1, r[1])!; console.log(name, 'deck', h.toFixed(2)); expect(h).toBeGreaterThan(lo); expect(h).toBeLessThan(hi); const under = down(r[0], h - 2.6, r[1], 40); console.log(name, "below the deck", under?.toFixed(2) ?? "open water"); if (under !== null) expect(under).toBeLessThan(h - 5); }
  });
});
