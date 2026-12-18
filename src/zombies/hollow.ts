import {
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DynamicDrawUsage,
  Float32BufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type Object3D,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { P } from '../strike/humanoid';

/**
 * The Hollow: the stranger Shamblers' own model. A starved, hunched corpse
 * with too-long arms, its ribcage torn open, a sculpted skull face with deep
 * sockets, a hanging jaw and rotten teeth, and fungus erupting from its back.
 *
 * It is built once, one merged mesh per skeleton part (in that part's joint
 * frame, facing −Z like the rest of the skeleton), so it walks, reaches and
 * lunges with the same poses as every other zombie. All Hollows are drawn as
 * instances: two draw calls per part however many there are.
 */

// ---- tiny seeded noise for lumps and mottled skin -------------------------
let seed = 20240611;
const rnd = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const perm: number[] = [];
for (let i = 0; i < 512; i++) perm.push(Math.floor(rnd() * 256));
const h3 = (x: number, y: number, z: number): number => perm[(perm[(perm[x & 255]! + y) & 255]! + z) & 255]! / 255;
const sm = (t: number): number => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
function vnoise(x: number, y: number, z: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = sm(x - xi), yf = sm(y - yi), zf = sm(z - zi);
  return lerp(
    lerp(lerp(h3(xi, yi, zi), h3(xi + 1, yi, zi), xf), lerp(h3(xi, yi + 1, zi), h3(xi + 1, yi + 1, zi), xf), yf),
    lerp(lerp(h3(xi, yi, zi + 1), h3(xi + 1, yi, zi + 1), xf), lerp(h3(xi, yi + 1, zi + 1), h3(xi + 1, yi + 1, zi + 1), xf), yf),
    zf,
  );
}
const fbm = (x: number, y: number, z: number): number => vnoise(x, y, z) * 0.6 + vnoise(x * 2.3, y * 2.3, z * 2.3) * 0.4;

type V3 = [number, number, number];
/** How much heavier than the starved original: thicker limbs and a fuller body, so it reads at a distance. */
const BULK = 1.55;
const UP = new Vector3(0, 1, 0);

// Colours
const SKIN = new Color(0xb8bfa4);
const SKIN_D = new Color(0x8a917a);
const BRUISE = new Color(0x7a5a72);
const ROT = new Color(0x6a5a3e);
const PANTS = new Color(0x56627a);
const BONE = new Color(0xc9bd98);
const TOOTH = [new Color(0xa89868), new Color(0x86714a), new Color(0x4e3c22)];
const GUM = new Color(0x2c090c);
const WET = new Color(0x2a0508);
const VOID = new Color(0x060304);
const SHELL = new Color(0x262918);
const STALK = new Color(0x3a3322);
const NAIL = new Color(0x1a1510);
const HAIR = new Color(0x15120f);
const GLOW = new Color(0x9dff3a);
const GLOW_HOT = new Color(0xc8ff5a);

/** Collects the geometry of one skeleton part (lit, and glowing). */
class Part {
  readonly lit: BufferGeometry[] = [];
  readonly glow: BufferGeometry[] = [];

  /** Add `g` (already placed in this part's frame), coloured. `mottle` gives it blotchy skin. */
  add(g: BufferGeometry, colour: Color, opts: { mottle?: number; glow?: boolean; shade?: (n: Vector3, p: Vector3) => number } = {}): void {
    g.deleteAttribute('uv');
    if (!g.index) throw new Error('hollow: unindexed part');
    g.computeVertexNormals();
    const pos = g.attributes.position!;
    const nor = g.attributes.normal!;
    const cols: number[] = [];
    const c = new Color();
    const p = new Vector3();
    const n = new Vector3();
    for (let i = 0; i < pos.count; i++) {
      p.set(pos.getX(i), pos.getY(i), pos.getZ(i));
      n.set(nor.getX(i), nor.getY(i), nor.getZ(i));
      c.copy(colour);
      if (opts.mottle) {
        const k = opts.mottle;
        const f = fbm(p.x * 24 + 3, p.y * 24, p.z * 24);
        c.multiplyScalar(0.72 + f * 0.56);
        const b = fbm(p.x * 6 + 11, p.y * 6, p.z * 6);
        if (b > 0.62) c.lerp(BRUISE, Math.min(1, (b - 0.62) * 3) * k);
        if (b < 0.3) c.lerp(ROT, Math.min(1, (0.3 - b) * 3) * k);
      }
      if (opts.shade) c.multiplyScalar(opts.shade(n, p));
      cols.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new Float32BufferAttribute(cols, 3));
    (opts.glow ? this.glow : this.lit).push(g);
  }
}

/** Push each vertex out along its normal by noise: lumpy, organic rather than smooth. */
function lump<T extends BufferGeometry>(g: T, amt: number, freq: number): T {
  g.computeVertexNormals();
  const p = g.attributes.position!;
  const n = g.attributes.normal!;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const d = (fbm(x * freq + 9, y * freq, z * freq) - 0.5) * amt;
    p.setXYZ(i, x + n.getX(i) * d, y + n.getY(i) * d, z + n.getZ(i) * d);
  }
  return g;
}

const tq = new Quaternion();
const tv = new Vector3();
/** A tapered, lumpy tube from a to b (plus a ball at a for the joint). */
function limb(part: Part, a: V3, b: V3, r1: number, r2: number, colour: Color, mottle = 1, lm = 0.2, seg = 7): void {
  r1 *= BULK;
  r2 *= BULK;
  const A = new Vector3(...a), B = new Vector3(...b);
  const d = B.clone().sub(A);
  const g = lump(new CylinderGeometry(r2, r1, d.length(), seg, 2), r1 * lm, 9);
  tq.setFromUnitVectors(UP, d.normalize());
  g.applyQuaternion(tq);
  tv.copy(A).add(B).multiplyScalar(0.5);
  g.translate(tv.x, tv.y, tv.z);
  part.add(g, colour, { mottle });
  const j = lump(new SphereGeometry(r1 * 1.02, seg, 4), r1 * lm, 9);
  j.translate(...a);
  part.add(j, colour, { mottle });
}
function blob(part: Part, at: V3, r0: number, colour: Color, sc: V3 = [1, 1, 1], lm = 0.2, mottle = 1, rot?: V3, glow = false): void {
  const r = r0 * BULK;
  const g = lump(new SphereGeometry(r, 11, 8), r * lm, 0.7 / r);
  g.scale(...sc);
  if (rot) {
    g.rotateX(rot[0]);
    g.rotateY(rot[1]);
    g.rotateZ(rot[2]);
  }
  g.translate(...at);
  part.add(g, colour, { mottle, glow });
}
function cone(part: Part, at: V3, dir: V3, len: number, r: number, colour: Color, seg = 5, glow = false): void {
  const g = new ConeGeometry(r, len, seg);
  const d = new Vector3(...dir).normalize();
  g.applyQuaternion(tq.setFromUnitVectors(UP, d));
  tv.set(...at).addScaledVector(d, len / 2);
  g.translate(tv.x, tv.y, tv.z);
  part.add(g, colour, { glow });
}
/** Glowing fungus: dark stalks with glowing caps, and a crust of shell lumps. */
function fungus(part: Part, at: V3, n: number, size: number, dir: V3, crust = true): void {
  const d = new Vector3(...dir).normalize();
  for (let i = 0; i < n; i++) {
    const o = new Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(size * 1.2).add(new Vector3(...at));
    const dd = d.clone().add(new Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(0.9)).normalize();
    const len = size * (0.5 + rnd() * 1.1);
    cone(part, o.toArray() as V3, dd.toArray() as V3, len, size * 0.06, STALK, 4);
    const cap = new SphereGeometry(size * (0.09 + rnd() * 0.1), 5, 3, 0, Math.PI * 2, 0, 1.5);
    cap.applyQuaternion(tq.setFromUnitVectors(UP, dd));
    const top = o.clone().addScaledVector(dd, len);
    cap.translate(top.x, top.y, top.z);
    part.add(cap, rnd() < 0.3 ? GLOW_HOT : GLOW, { glow: true });
  }
  if (crust) for (let i = 0; i < n; i++) blob(part, [at[0] + (rnd() - 0.5) * size * 1.4, at[1] + (rnd() - 0.5) * size * 1.4, at[2] + (rnd() - 0.5) * size], size * (0.08 + rnd() * 0.12), SHELL, [1, 0.7, 1], 0.4, 0);
}
function finger(part: Part, base: V3, dir: V3, len: number, r0: number, bend: number): void {
  let p = new Vector3(...base);
  const d = new Vector3(...dir).normalize();
  for (let k = 0; k < 3; k++) {
    const l = len * [0.42, 0.33, 0.25][k]!;
    const q = p.clone().addScaledVector(d, l);
    limb(part, p.toArray() as V3, q.toArray() as V3, r0 * (1 - k * 0.18), r0 * (1 - (k + 1) * 0.18), SKIN, 1, 0.05, 5);
    p = q;
    d.add(new Vector3(0, 0, -bend)).normalize();
  }
  cone(part, p.toArray() as V3, d.toArray() as V3, len * 0.26, r0 * 0.6, NAIL, 4);
}
/** A long clawed hand hanging from `wrist`, fingers pointing `down`. */
function hand(part: Part, wrist: V3, side: number): void {
  const w = new Vector3(...wrist);
  blob(part, [w.x, w.y - 0.05, w.z], 0.034, SKIN, [0.5, 1.35, 1.0], 0.15);
  for (let i = 0; i < 4; i++) {
    const b: V3 = [w.x + side * 0.005, w.y - 0.09, w.z + (i - 1.5) * 0.017];
    finger(part, b, [side * 0.1, -1, (i - 1.5) * 0.18], 0.16 - Math.abs(i - 1.3) * 0.015, 0.0085, 0.35);
  }
  finger(part, [w.x - side * 0.02, w.y - 0.06, w.z - 0.03], [-side * 0.5, -1, -0.5], 0.09, 0.009, 0.2);
}

// ---- the skull: one sculpted surface ---------------------------------------
const gauss = (v: Vector3, c: Vector3, w: number): number => Math.exp(-v.distanceToSquared(c) / (w * w));
const N = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z).normalize();
function skull(part: Part, at: V3): void {
  const g = new SphereGeometry(0.1, 34, 26);
  const p = g.attributes.position!;
  const v = new Vector3();
  const eyeL = N(-0.38, 0.2, -0.9), eyeR = N(0.38, 0.2, -0.9);
  const dark: number[] = [];
  for (let i = 0; i < p.count; i++) {
    v.set(p.getX(i), p.getY(i), p.getZ(i));
    const n = v.clone().normalize();
    let d = 0;
    const sock = gauss(n, eyeL, 0.24) + gauss(n, eyeR, 0.24);
    d -= 0.03 * sock;
    d += 0.009 * (gauss(n, N(-0.36, 0.47, -0.8), 0.17) + gauss(n, N(0.36, 0.47, -0.8), 0.17));
    d += 0.008 * (gauss(n, N(-0.66, -0.05, -0.74), 0.17) + gauss(n, N(0.66, -0.05, -0.74), 0.17));
    const hol = gauss(n, N(-0.55, -0.4, -0.72), 0.24) + gauss(n, N(0.55, -0.4, -0.72), 0.24);
    d -= 0.02 * hol;
    d -= 0.012 * (gauss(n, N(-0.9, 0.3, -0.25), 0.3) + gauss(n, N(0.9, 0.3, -0.25), 0.3));
    const nose = gauss(n, N(0, -0.05, -1), 0.11);
    d -= 0.022 * nose;
    const mouth = Math.exp(-((n.y + 0.42) ** 2) / 0.012) * Math.exp(-(n.x ** 2) / 0.12) * Math.max(0, -n.z);
    d -= 0.04 * mouth;
    if (n.y < -0.55) d -= 0.09 * (-0.55 - n.y);
    d += 0.012 * Math.max(0, n.y) * Math.max(0, n.z);
    d += (fbm(n.x * 9, n.y * 9, n.z * 9) - 0.5) * 0.004;
    v.copy(n).multiplyScalar(0.1 + d);
    p.setXYZ(i, v.x * 0.86, v.y * 1.16, v.z * 1.08);
    dark.push(Math.min(1, sock * 1.4 + nose * 1.6 + mouth * 1.8 + hol * 0.35));
  }
  g.translate(...at);
  let k = 0;
  part.add(g, SKIN, { mottle: 0.7, shade: () => 1 - dark[k++]! * 0.88 });
}

function build(): Part[] {
  const parts = Array.from({ length: 13 }, () => new Part());
  const pel = parts[P.pelvis]!, tor = parts[P.torso]!, hd = parts[P.head]!;
  // Pelvis: shredded trouser seat and a thin waist.
  blob(pel, [0, 0.02, 0], 0.12, PANTS, [1.25, 0.6, 0.85], 0.25, 0.6);
  // Legs: bony, knees knobbed, trousers torn off below the knee.
  for (const [u, l, sx] of [[P.legUL, P.legLL, -1], [P.legUR, P.legLR, 1]] as const) {
    const U = parts[u]!, L = parts[l]!;
    limb(U, [0, 0, 0], [0, -0.44, 0], 0.074, 0.062, PANTS, 0.6, 0.4);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      cone(U, [Math.cos(a) * 0.058, -0.4, Math.sin(a) * 0.058], [Math.cos(a) * 0.15, -1, Math.sin(a) * 0.15], 0.06 + rnd() * 0.12, 0.018, PANTS, 3);
    }
    limb(L, [0, 0, 0], [0, -0.44, 0], 0.044, 0.028, SKIN);
    blob(L, [0, 0, -0.01], 0.05, SKIN, [1, 0.9, 1.1], 0.25);
    blob(L, [0, -0.45, -0.06], 0.034, SKIN_D, [1, 0.6, 2.6], 0.2);
    for (let t = 0; t < 4; t++) cone(L, [(t - 1.5) * 0.016, -0.47, -0.14], [0, -0.3, -1], 0.03, 0.008, NAIL, 4);
    void sx;
  }
  // Torso (from the waist up 0.56 to the neck): the spine curls forward, the ribcage
  // bows out of stretched skin and is torn open at the front, fungus erupts from the back.
  const SP: V3[] = [[0, -0.05, 0], [0, 0.1, -0.01], [0, 0.24, -0.04], [0, 0.38, -0.1], [0, 0.5, -0.16], [0, 0.56, -0.18]];
  for (let i = 0; i < SP.length - 1; i++) limb(tor, SP[i]!, SP[i + 1]!, 0.06, 0.058, SKIN, 1, 0.25);
  blob(tor, [0, 0.08, -0.02], 0.09, SKIN, [1.2, 1.3, 0.9], 0.18);
  blob(tor, [0, 0.31, -0.04], 0.13, SKIN, [1.15, 1.3, 0.95], 0.1, 1, [0.5, 0, 0]);
  for (let i = 0; i < 8; i++) {
    const y = 0.2 + i * 0.034, rx = (0.128 - Math.abs(i - 4) * 0.006) * 1.55, rz = (0.1 - Math.abs(i - 4) * 0.005) * 1.6;
    const open = i < 5 ? 1.15 : 0.25;
    for (const sd of [-1, 1]) {
      // A rib: an arc round one side, from the spine at the back to the gap at the front.
      const t = new TorusGeometry(1, 0.012 / Math.max(rx, rz), 4, 10, Math.PI - open / 2);
      t.rotateX(Math.PI / 2);
      t.rotateY(sd > 0 ? Math.PI / 2 - open / 2 : -Math.PI / 2);
      t.scale(rx, Math.max(rx, rz), rz);
      t.rotateX(0.5);
      t.translate(0, y - 0.03, -0.05 - (y - 0.2) * 0.35);
      tor.add(t, i < 5 ? BONE : SKIN, { mottle: i < 5 ? 0.2 : 1 });
    }
  }
  blob(tor, [0, 0.26, -0.19], 0.06, VOID, [1.1, 1.2, 0.6], 0.1, 0);
  blob(tor, [0.015, 0.25, -0.2], 0.04, WET, [1.2, 1, 0.8], 0.45, 0);
  fungus(tor, [0.02, 0.27, -0.22], 5, 0.045, [0, -0.2, -1], false);
  for (const sd of [-1, 1]) {
    limb(tor, [sd * 0.02, 0.52, -0.18], [sd * 0.25, 0.5, -0.06], 0.016, 0.014, SKIN, 0.6, 0.1, 6);
    blob(tor, [sd * 0.13, 0.42, 0.06], 0.065, SKIN, [1, 1.1, 0.45], 0.2, 1, [0.6, 0, sd * 0.3]);
    blob(tor, [sd * 0.26, 0.5, 0], 0.052, SKIN, [1, 0.9, 1], 0.2);
  }
  for (let i = 1; i < 5; i++) {
    const p = SP[i]!;
    for (const sd of [-1, 1]) cone(tor, [sd * 0.03, p[1] + 0.02, p[2] + 0.07], [sd * 0.35, 0.55, 1], 0.1 + i * 0.035, 0.026, SHELL, 5);
  }
  fungus(tor, [0.06, 0.42, 0.1], 8, 0.08, [0.3, 0.7, 1]);
  fungus(tor, [-0.2, 0.5, 0.04], 4, 0.05, [-1, 0.6, 0]);
  // Arms: thin and far too long, the hands hanging to the knee.
  for (const [u, l, sd] of [[P.armUL, P.armLL, -1], [P.armUR, P.armLR, 1]] as const) {
    const U = parts[u]!, L = parts[l]!;
    limb(U, [0, 0, 0], [0, -0.33, 0], 0.042, 0.03, SKIN);
    limb(L, [0, 0, 0], [0, -0.4, 0], 0.03, 0.022, SKIN);
    blob(L, [0, 0, 0], 0.034, SKIN, [1, 1, 1], 0.25);
    hand(L, [0, -0.4, 0], sd);
    if (sd > 0) {
      limb(L, [0.012, -0.2, -0.02], [0.006, -0.36, -0.02], 0.005, 0.004, WET, 0, 0, 4);
    }
  }
  // Head: neck reaching forward from the shoulders, the skull hanging off it.
  limb(hd, [0, -0.02, 0], [0, 0.05, -0.1], 0.036, 0.032, SKIN);
  for (const sd of [-1, 1]) limb(hd, [sd * 0.025, -0.02, 0], [sd * 0.018, 0.05, -0.1], 0.009, 0.007, SKIN_D, 0.5, 0.1, 5);
  const H: V3 = [0, 0.1, -0.17];
  skull(hd, H);
  const at = (x: number, y: number, z: number): V3 => [H[0] + x, H[1] + y, H[2] + z];
  // Eyes deep in the sockets: one clouded with a green pinpoint, one sprouting fungus.
  blob(hd, at(-0.035, 0.03, -0.065), 0.0095, new Color(0x7d7b62), [1, 1, 1], 0, 0);
  blob(hd, at(-0.035, 0.03, -0.074), 0.0038, GLOW_HOT, [1, 1, 1], 0, 0, undefined, true);
  fungus(hd, at(0.035, 0.03, -0.07), 4, 0.022, [0.3, 0.2, -1], false);
  // Upper teeth: packed, stained, a few missing, a couple of long fangs.
  for (let t = 0; t < 16; t++) {
    if (t === 4 || t === 11) continue;
    const a = ((t - 7.5) / 16) * 2.0;
    const len = 0.009 + rnd() * 0.008 + (t === 5 || t === 10 ? 0.008 : 0);
    const c = new ConeGeometry(0.0042, len, 4);
    c.rotateX(Math.PI + 0.2 * -1 + (rnd() - 0.5) * 0.35);
    c.rotateZ((rnd() - 0.5) * 0.4);
    c.translate(...at(Math.sin(a) * 0.038, -0.042 - len / 2 + 0.003, -Math.cos(a) * 0.026 - 0.072));
    hd.add(c, TOOTH[t % 7 === 3 ? 2 : t % 3 === 0 ? 1 : 0]!);
  }
  const gum = new TorusGeometry(0.034, 0.004, 4, 14, Math.PI * 0.95);
  gum.rotateX(Math.PI / 2);
  gum.rotateY(Math.PI + Math.PI * 0.025);
  gum.scale(1.18, 1, 0.82);
  gum.translate(...at(0, -0.036, -0.068));
  hd.add(gum, GUM);
  // Lower jaw hanging open off one hinge, with its own teeth and a dark tongue.
  const jaw: BufferGeometry[] = [];
  const jp = new Part();
  const jg = new SphereGeometry(0.06, 22, 12, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55);
  jg.scale(1.05, 0.75, 1.2);
  jp.add(jg, SKIN, { mottle: 0.7 });
  blob(jp, [0, -0.004, -0.01], 0.026, new Color(0x3e1a1e), [0.9, 0.3, 1.4], 0.25, 0);
  for (let t = 0; t < 14; t++) {
    if (t === 6 || t === 9) continue;
    const a = ((t - 6.5) / 14) * 1.9;
    const len = 0.008 + rnd() * 0.008;
    const c = new ConeGeometry(0.0038, len, 4);
    c.rotateX(0.2 + (rnd() - 0.5) * 0.35);
    c.translate(Math.sin(a) * 0.04, len / 2 - 0.003, -Math.cos(a) * 0.048);
    jp.add(c, TOOTH[t % 4 === 1 ? 1 : 0]!);
  }
  for (const g of jp.lit) {
    g.rotateX(-0.85);
    g.rotateZ(0.2);
    g.translate(...at(0.0, -0.06, -0.03));
    jaw.push(g);
  }
  hd.lit.push(...jaw);
  // Blood running from the mouth, and thin lank hair over a bare scalp.
  limb(hd, at(0, -0.09, -0.08), at(0.004, -0.16, -0.06), 0.0035, 0.002, WET, 0, 0, 4);
  for (let i = 0; i < 22; i++) {
    const a = Math.PI * (0.2 + rnd() * 1.6), b = 0.25 + rnd() * 1.0;
    const p: V3 = [Math.cos(a) * 0.086 * Math.sin(b), 0.05 + Math.cos(b) * 0.1, Math.abs(Math.sin(a)) * 0.09 * Math.sin(b) + 0.01];
    cone(hd, at(...p), [p[0] * 2, -1.2, p[2] * 2 + 0.3], 0.07 + rnd() * 0.07, 0.004, HAIR, 3);
  }
  return parts;
}

const MAX = 24;
/** One instanced mesh pair per skeleton part; `push` a zombie's joint frames each frame. */
export class HollowRenderer {
  private readonly lit: (InstancedMesh | null)[] = [];
  private readonly glow: (InstancedMesh | null)[] = [];
  private n = 0;

  constructor(scene: Object3D) {
    const litMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.62 });
    const glowMat = new MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    for (const part of build()) {
      const mk = (gs: BufferGeometry[], mat: MeshStandardMaterial | MeshBasicMaterial, shadow: boolean): InstancedMesh | null => {
        if (!gs.length) return null;
        const merged = mergeGeometries(gs, false);
        if (!merged) return null;
        const m = new InstancedMesh(merged, mat, MAX);
        m.instanceMatrix.setUsage(DynamicDrawUsage);
        m.count = 0;
        m.frustumCulled = false;
        m.castShadow = shadow;
        m.receiveShadow = shadow;
        scene.add(m);
        return m;
      };
      this.lit.push(mk(part.lit, litMat, true));
      this.glow.push(mk(part.glow, glowMat, false));
    }
  }

  set visible(on: boolean) {
    for (const m of [...this.lit, ...this.glow]) if (m) m.visible = on;
  }

  begin(): void {
    this.n = 0;
  }

  /** Draw one Hollow posed by these joint frames; false if the pool is full. */
  push(frames: readonly Matrix4[]): boolean {
    if (this.n >= MAX) return false;
    for (let i = 0; i < this.lit.length; i++) {
      const f = frames[i];
      if (!f) continue;
      this.lit[i]?.setMatrixAt(this.n, f);
      this.glow[i]?.setMatrixAt(this.n, f);
    }
    this.n++;
    return true;
  }

  end(): void {
    for (const m of [...this.lit, ...this.glow]) {
      if (!m) continue;
      m.count = this.n;
      m.instanceMatrix.needsUpdate = true;
    }
  }
}
