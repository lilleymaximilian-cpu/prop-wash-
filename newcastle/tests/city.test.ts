import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Net } from '../src/world/data';
type P = [number, number]; const j = <T>(f: string) => JSON.parse(readFileSync(f, 'utf8')) as T;
const src = j<{ landmarks: Record<string, P>; bridges: Record<string, P[]> }>('tests/sources.json'), lm = j<{ buildings: Record<string, { rings: P[][] }>; lines: Record<string, P[][]>; millennium: P[][] }>('public/data/landmarks.json'), net = j<Net>('public/data/roads.json'), code = readFileSync('src/world/landmarks.ts', 'utf8');
const centroid = (r: P[]): P => { let a = 0, x = 0, y = 0; r.forEach((p, i) => { const q = r[(i + 1) % r.length]!, c = p[0] * q[1] - q[0] * p[1]; a += c; x += (p[0] + q[0]) * c; y += (p[1] + q[1]) * c; }); return [x / (3 * a), y / (3 * a)]; };
const toLine = (p: P, l: P[]): number => Math.min(...l.slice(1).map((b, i) => { const a = l[i]!, dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]); }));
describe('the city against its sources', () => {
  for (const [k, c] of Object.entries(src.landmarks)) it(`${k} stands within 5 m of its mapped position`, () => { const a = centroid(lm.buildings[k]!.rings[0]!); expect(Math.hypot(a[0] - c[0], a[1] - c[1])).toBeLessThan(5); });
  it("Grey's Monument stands within 5 m of 54.97385 N, 1.61315 W", () => { const m = /make\('Grey\\'s Monument', \(b\) => \{ b\.base = SAND; const x = (-?[\d.]+), y = (-?[\d.]+)/.exec(code)!; expect(Math.hypot(+m[1]!, +m[2]!)).toBeLessThan(5); });
  // Points near the river only: the bridges carry on as ordinary road beyond it.
  for (const [n, l] of Object.entries(src.bridges)) it(`${n} lies within 5 m of its mapped line`, () => { const mine = n.startsWith('Gateshead') ? lm.millennium : lm.lines[n]!, pts = mine.flat(); const lines: P[][] = []; for (let i = 0; i + 1 < l.length; i++) if (Math.hypot(l[i]![0] - l[i + 1]![0], l[i]![1] - l[i + 1]![1]) < 420) lines.push([l[i]!, l[i + 1]!]); expect(pts.length).toBeGreaterThan(1); for (const p of pts) expect(Math.min(...lines.map((q) => toLine(p, q)))).toBeLessThan(5); });
  it('has every street the drive needs, and the right ones closed to cars', () => { const has = (n: string, a: string) => net.roads.some((r) => r.n === n && r.a === a); for (const n of ['Grey Street', 'Mosley Street', 'Tyne Bridge', 'Quayside', 'Swing Bridge']) expect(has(n, 'all'), n).toBe(true); expect(has('Northumberland Street', 'ped')).toBe(true); expect(has('High Level Bridge', 'bus')).toBe(true); });
});
