/*
 * Builds the bank just as the game does and writes out its shapes, and the
 * lamps that light it, for bake.cpp. The lamps are only ever used here, so
 * there can be as many as look good.
 */
import { writeFileSync } from 'node:fs';
import { Matrix3, Vector3, type Mesh, type Object3D } from 'three';
import { StaticBuilder } from '../../src/world/builder';
import { Doors } from '../../src/world/doors';
import { BANK } from '../../src/world/layout';
import { buildBank } from '../../src/world/structures/bank';
import { PROBES } from '../../src/world/structures/bankSkin';
import { terrainHeight } from '../../src/world/terrain';

const ground = terrainHeight(BANK.x, BANK.z);
const solid = new Proxy({}, { get: () => () => 0 }) as never;
const b = new StaticBuilder(solid, 7);
const lit = b.twin(77);
b.levelPlot = lit.levelPlot = true;
b.setFrame(BANK.x, ground, BANK.z, BANK.headingDeg);
const doorBits: Object3D[] = [];
const doors = new Doors((o) => doorBits.push(o), solid);
const bank = buildBank(b, lit, () => {}, doors);

type V3 = [number, number, number];
/** at, radius (how soft its shadows are), strength, warmth (0 cool, 1 warm), and which way it points with how tightly (0: every way). */
interface Lamp { at: V3; r: number; power: number; warm: number; to?: V3; tight?: number }
const UP: V3 = [0, 1, 0];
const DOWN: V3 = [0, -1, 0];
const [F, HALL, C, B, BC] = [0.9, 7.86, 4.1, -3.3, 0.5];
const inside: Lamp[] = [];
// The hall: chandeliers, wall lamps, a glow behind the cornice, a light over each till.
for (const [x, z] of [[-1.9, -6.3], [-1.9, -1.2], [-9.6, -1.2]] as const) inside.push({ at: [x, HALL - 1.45, z], r: 0.7, power: 6.2, warm: 0.72 });
for (const z of [-9, -5.4, -1]) inside.push({ at: [-14.1, F + 3.1, z], r: 0.1, power: 0.85, warm: 0.85 });
for (let x = -13.5; x < 6; x += 2.1) for (const z of [-9.75, 1.2]) inside.push({ at: [x, HALL - 0.62, z], r: 0.15, power: 0.2, warm: 0.9, to: UP, tight: 1 });
for (const x of [-12.6, -9.6, -6.6, -3.6, -0.6]) inside.push({ at: [x, F + 2.24, -1.72], r: 0.12, power: 0.55, warm: 0.8, to: DOWN, tight: 1 });
for (const x of [-6.6, -4.6, -2.6]) inside.push({ at: [x, 7.0, 0.7], r: 0.1, power: 0.8, warm: 0.7, to: [0, -0.75, 0.66], tight: 3 });
// The manager's: the bar over the desk, the desk lamp, one over the portrait, a floor lamp's worth in the corner.
for (const x of [9.9, 10.9]) inside.push({ at: [x, HALL - 1.78, -6.8], r: 0.25, power: 4.2, warm: 0.25 });
inside.push({ at: [10.8, F + 1.06, -6], r: 0.06, power: 0.3, warm: 0.95, to: DOWN, tight: 0.6 });
inside.push({ at: [10.5, 6.15, -4.3], r: 0.08, power: 0.9, warm: 0.85, to: [0, -0.86, 0.5], tight: 3 });
// The security room: dim panels, and what comes off the screens.
for (const x of [8.6, 12.2]) inside.push({ at: [x, C - 0.08, -0.8], r: 0.3, power: 4.6, warm: 0.15, to: DOWN, tight: 1 });
for (let i = 0; i < 5; i++) for (const y of [1.55, 2.35]) inside.push({ at: [8.36 + i * 1.02, F + y, -2.9], r: 0.3, power: 0.2, warm: 0, to: [0, 0, 1], tight: 1 });
// Staff only: plain panels.
for (const x of [-12, -7, -2, 3, 8, 13]) inside.push({ at: [x, 3.8, 2.9], r: 0.35, power: 3.2, warm: 0.3, to: DOWN, tight: 0.8 });
for (const [x, z] of [[-11.6, 6.6], [-7.4, 7.6]] as const) inside.push({ at: [x, C - 0.1, z], r: 0.35, power: 5.4, warm: 0.6, to: DOWN, tight: 0.7 });
for (const z of [5.8, 8.6]) inside.push({ at: [0, C - 0.1, z], r: 0.4, power: 5.4, warm: 0.15, to: DOWN, tight: 0.8 });
inside.push({ at: [13, 3.8, 4.6], r: 0.3, power: 2.3, warm: 0.2 }, { at: [14.2, 6.9, 8.2], r: 0.3, power: 2.6, warm: 0.2 }, { at: [8.4, HALL - 0.12, 9.2], r: 0.35, power: 4.6, warm: 0.2, to: DOWN, tight: 0.6 });
inside.push({ at: [8.4, 0.3, 5.2], r: 0.2, power: 0.9, warm: 0.2 });
// Down below: hard light from above, dark between.
for (const z of [-4, 1, 6]) inside.push({ at: [1, BC - 0.12, z], r: 0.28, power: 9.5, warm: 0.25, to: DOWN, tight: 1.6 });
for (let i = 0; i < 3; i++) inside.push({ at: [-1.9 + i * 1.35, B + 1.7, 7.75], r: 0.1, power: 0.28, warm: 0.8 });
inside.push({ at: [-0.9, BC - 0.15, 1], r: 0.1, power: 5.2, warm: 0.35, to: [-0.62, -0.78, 0], tight: 7 });
for (const z of [-4.2, -1.4, 1.4]) inside.push({ at: [8.3, BC - 0.12, z], r: 0.28, power: 7, warm: 0.25, to: DOWN, tight: 1.2 });
for (const x of [-10.5, -5.5]) for (const z of [-3, 1, 5]) inside.push({ at: [x, BC - 0.12, z], r: 0.22, power: 6.2, warm: 0.12, to: DOWN, tight: 1.1 });
for (const z of [-1.9, 3.9]) inside.push({ at: [-8.9, BC - 0.1, z + 0.4], r: 0.06, power: 10, warm: 0.8, to: [-0.2, -0.97, -0.1], tight: 14 });
for (const [x, z] of [[-6, -4.3], [-7.6, -4.3], [-6, 6.2], [-7.8, 6.2]] as const) inside.push({ at: [x, BC - 0.1, z + (z < 0 ? 0.5 : -0.5)], r: 0.06, power: 5, warm: 0.4, to: DOWN, tight: 9 });
for (let z = -4.6; z < 7.4; z += 1.7) inside.push({ at: [-11.3, BC - 0.16, z], r: 0.06, power: 3.2, warm: 0.4, to: [-0.45, -0.89, 0], tight: 6 });
for (let x = -11.6; x < -3.6; x += 1.7) for (const s of [-1, 1]) inside.push({ at: [x, BC - 0.16, s < 0 ? -4.8 : 6.8], r: 0.06, power: 3.2, warm: 0.4, to: [0, -0.89, 0.45 * s], tight: 6 });
inside.push({ at: [-6.1, B + 1.52, 1.14], r: 0.04, power: 0.5, warm: 0.8, to: [-0.4, -0.9, -0.1], tight: 3 }, { at: [4.85, 1.95, -2.2], r: 0.06, power: 0.22, warm: 0.9, to: DOWN, tight: 1 });
for (const x of [-12.6, -9.6, -6.6, -3.6, -0.6]) inside.push({ at: [x - 0.86, F + 1.4, -1.74], r: 0.06, power: 0.16, warm: 0.9, to: DOWN, tight: 1 });
// After dark, outside: the lanterns, lights at the feet of the columns, the lamps over the alley.
const outside: Lamp[] = [];
for (const s of [-1, 1]) {
  outside.push({ at: [s * 2.55, 4.1, -11.2], r: 0.16, power: 1.7, warm: 1 }, { at: [s * 8.35, 3.02, -14.5], r: 0.24, power: 1.5, warm: 1 }, { at: [s * 8.35, 3.02, -13.7], r: 0.24, power: 1.5, warm: 1 });
}
outside.push({ at: [0, 5.94, -11.9], r: 0.2, power: 4.5, warm: 1 });
for (const x of [-7.1, -5.9, -4.1, -2.4, 2.4, 4.1, 5.9, 7.1]) outside.push({ at: [x, F + 0.12, -11.35], r: 0.1, power: 1.3, warm: 0.95, to: [0, 0.96, 0.28], tight: 2 });
for (const x of [-12.3, -10.6, -8.9, 8.9, 10.6, 12.3]) outside.push({ at: [x, 0.95, -11.35], r: 0.1, power: 1.2, warm: 0.95, to: [0, 0.94, 0.34], tight: 2 });
for (const x of [-1.6, 11, -12]) outside.push({ at: [x, 3.74, 10.9], r: 0.15, power: 1.6, warm: 0.9, to: DOWN, tight: 0.6 });
for (let i = 0; i < 8; i++) outside.push({ at: [Math.cos((i * Math.PI) / 4) * 3.9, 8.6, -4.6 + Math.sin((i * Math.PI) / 4) * 3.9], r: 0.1, power: 0.7, warm: 1, to: UP, tight: 1 });

// ---------------------------------------------------------------- writing it out
const bits: Buffer[] = [];
const u32 = (...n: number[]) => bits.push(Buffer.from(new Uint32Array(n).buffer));
const f32 = (a: ArrayLike<number>) => bits.push(Buffer.from(new Float32Array(a).buffer));
const HOW = { still: 0, loose: 1, door: 2, ghost: 3, outside: 4 } as const;
const p = new Vector3();
const n3 = new Matrix3();
/** In the bank's own frame, whatever it hangs from. */
function shape(m: Mesh): void {
  m.updateWorldMatrix(true, false);
  n3.getNormalMatrix(m.matrixWorld);
  const g = m.geometry;
  const [pos, nor, col] = [g.getAttribute('position'), g.getAttribute('normal'), g.getAttribute('color')];
  const [P, N] = [new Float32Array(pos.count * 3), new Float32Array(pos.count * 3)];
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
    P.set([BANK.x - p.x, p.y - ground, BANK.z - p.z], i * 3);
    p.fromBufferAttribute(nor, i).applyMatrix3(n3).normalize();
    N.set([-p.x, p.y, -p.z], i * 3);
  }
  u32(pos.count, g.index!.count / 3);
  f32(P);
  f32(N);
  f32(col.array as Float32Array);
  bits.push(Buffer.from(new Uint32Array(g.index!.array).buffer));
}
const inDoor = (m: Mesh) => m.material === bank.outside.main.material;
u32(bank.skins.length);
for (const { mesh, how } of bank.skins) {
  u32(HOW[how], inDoor(mesh) ? 1 : 0);
  shape(mesh);
}
const bulbs = [bank.interiors[1]!, bank.interiors[3]!];
u32(bulbs.length);
bulbs.forEach(shape);
for (const list of [inside, outside]) {
  u32(list.length);
  for (const l of list) {
    const d = new Vector3(...(l.to ?? [0, 0, 0]));
    if (l.to) d.normalize();
    f32([...l.at, l.r, d.x, d.y, d.z, l.to ? l.tight ?? 1 : 0, l.power, l.warm]);
  }
}
f32([...PROBES.hall, ...PROBES.vault]);
writeFileSync(process.argv[2]!, Buffer.concat(bits));
let tris = 0;
for (const s of bank.skins) tris += s.mesh.geometry.index!.count / 3;
console.log(`${bank.skins.length} meshes, ${tris} triangles, ${inside.length + outside.length} lamps`);
