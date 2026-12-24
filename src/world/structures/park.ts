import {
  BufferAttribute, BufferGeometry, Color, CylinderGeometry, IcosahedronGeometry, Matrix4, Mesh, MeshPhongMaterial, Shape, ShapeGeometry, SphereGeometry, type Object3D,
} from 'three';
import { addBin } from '../bins';
import { mulberry32, type StaticBuilder } from '../builder';
import { shoreRing } from '../countryside';
import { PARK } from '../layout';
import { makeSign } from '../sign';
import { drawnHeight } from '../terrain';

/*
 * Jubilee Park: a boating lake with a stone footbridge over its waist, a
 * bandstand, a play area, flower beds and benches, inside iron railings.
 * Drawn in the park's own coordinates (its middle at the origin, square to
 * the map), all of it part of the ordinary merged scenery bar the water.
 */

const nc = { collide: false } as const;
const STONE = 0xb5ab95;
const STONE_DARK = 0x958b76;
const IRON = 0x1d2a26;
const WOOD = 0x7b5a3c;
const LEAD = 0x5f6d70;
/** Water level above the grass (m): it stands just under the kerb round it. */
const WATER = 0.05;

/** Gates in the railings: which side, where along it, how wide. */
const EDGE = { x0: -26, x1: 24.5, z0: -25, z1: 18.9 };

export function buildPark(b: StaticBuilder, glow: StaticBuilder): Object3D[] {
  shore(b);
  bridge(b);
  b.pushFrame(-14, 0, -19.2);
  bandstand(b, glow);
  b.popFrame();
  playground(b);
  railings(b);
  furniture(b);
  ducks(b);
  const name = makeSign('JUBILEE PARK', 2.6, 0.5, '#173d2c', '#f0e6c8');
  name.position.copy(b.toWorld(EDGE.x1 + 0.06, 1.75, -4.6));
  name.rotation.y = Math.PI / 2;
  b.box(EDGE.x1, 1.75, -4.6, 0.08, 0.62, 2.75, 0x102a1f, nc);
  for (const z of [-5.8, -3.4]) b.box(EDGE.x1, 1, z, 0.1, 2, 0.1, IRON, nc);
  return [water(b), name];
}

/** A ready-coloured shape put in at a spot in the current frame. */
export function put(b: StaticBuilder, geo: BufferGeometry, x: number, y: number, z: number, color: number, scale: [number, number, number] = [1, 1, 1], yaw = 0): void {
  const c = new Color(color);
  const n = geo.getAttribute('position').count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  geo.setAttribute('color', new BufferAttribute(col, 3));
  const at = b.toWorld(x, y, z);
  geo.applyMatrix4(new Matrix4().makeScale(...scale));
  geo.applyMatrix4(new Matrix4().makeRotationY(yaw));
  geo.applyMatrix4(new Matrix4().makeRotationFromQuaternion(b.rotation));
  geo.applyMatrix4(new Matrix4().makeTranslation(at.x, at.y, at.z));
  b.raw(geo, color);
}

// ---------------------------------------------------------------- the lake

/** Coping stones round the water's edge, each a shade different. */
function shore(b: StaticBuilder): void {
  const n = 104;
  const inner = shoreRing(-0.12, n);
  const outer = shoreRing(0.5, n);
  const rand = mulberry32(61);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ax = (inner[i]![0] + outer[i]![0]) / 2 - PARK.x;
    const az = (inner[i]![1] + outer[i]![1]) / 2 - PARK.z;
    const bx = (inner[j]![0] + outer[j]![0]) / 2 - PARK.x;
    const bz = (inner[j]![1] + outer[j]![1]) / 2 - PARK.z;
    if (Math.abs((ax + bx) / 2) < 1.5) continue; // under the bridge's ends
    const len = Math.hypot(bx - ax, bz - az);
    const yawDeg = (Math.atan2(-(bz - az), bx - ax) * 180) / Math.PI;
    b.box((ax + bx) / 2, 0.02, (az + bz) / 2, len + 0.02, 0.32 + rand() * 0.02, 0.62, new Color(STONE).multiplyScalar(0.86 + rand() * 0.2), { yawDeg });
  }
}

function water(b: StaticBuilder): Mesh {
  const ring = shoreRing(0.1, 104);
  const shape = new Shape();
  ring.forEach(([x, z], i) => (i ? shape.lineTo(x - PARK.x, -(z - PARK.z)) : shape.moveTo(x - PARK.x, -(z - PARK.z))));
  const geo = new ShapeGeometry(shape).rotateX(-Math.PI / 2);
  const mat = new MeshPhongMaterial({ color: 0x24473f, specular: 0xfff4dc, shininess: 220, transparent: true, opacity: 0.88 });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uTime = waterTime;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = (modelMatrix * vec4(position, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vAt;
uniform float uTime;
vec2 slope(vec2 p) {
  vec2 g = vec2(0.0);
  float t = uTime;
  g += vec2(0.8, 0.6) * cos(dot(p, vec2(0.8, 0.6)) * 2.1 + t * 1.1);
  g += vec2(-0.5, 0.87) * cos(dot(p, vec2(-0.5, 0.87)) * 3.7 - t * 1.6);
  g += vec2(0.95, -0.3) * cos(dot(p, vec2(0.95, -0.3)) * 6.3 + t * 2.1 + sin(p.y * 1.3) * 1.5);
  g += vec2(0.2, -0.98) * cos(dot(p, vec2(0.2, -0.98)) * 9.7 - t * 2.7 + sin(p.x * 1.9) * 1.5) * 0.7;
  return g;
}`)
      // Ripples tilt the surface; they flatten out with distance so the far side doesn't sparkle.
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
float far = length(vViewPosition);
vec2 tilt = slope(vAt.xz) * 0.028 / (1.0 + far * 0.03);
vec3 upWorld = normalize(vec3(-tilt.x, 1.0, -tilt.y));
normal = normalize((viewMatrix * vec4(upWorld, 0.0)).xyz);
float grazing = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
vec3 mirrored = mix(vec3(0.30, 0.44, 0.60), vec3(0.62, 0.72, 0.82), grazing);
diffuseColor.rgb = mix(diffuseColor.rgb, mirrored, 0.12 + 0.78 * grazing);
diffuseColor.a = mix(diffuseColor.a, 1.0, grazing);`);
  };
  const mesh = new Mesh(geo, mat);
  mesh.position.copy(b.toWorld(0, WATER, 0));
  mesh.receiveShadow = true;
  mesh.updateMatrixWorld(true);
  return mesh;
}

export const waterTime = { value: 0 };

/** Heads bent, tails up: a few ducks and two swans sat on the water. */
function ducks(b: StaticBuilder): void {
  const spots: [number, number, number, boolean][] = [[-12, -4, 0.4, false], [-10.8, -3.2, 0.9, false], [-13.2, -2.2, 0.2, false], [9, 2.6, 2.4, false], [10.2, 3.1, 2.1, false], [12, -3, 4.2, true], [10.4, -4.2, 3.7, true]];
  for (const [x, z, yaw, swan] of spots) {
    const k = swan ? 1.9 : 1;
    b.pushFrame(x, WATER, z, (yaw * 180) / Math.PI);
    const body = swan ? 0xf1f0ea : 0x7a6a56;
    put(b, new SphereGeometry(0.16 * k, 10, 7), 0, 0.05 * k, 0, body, [0.75, 0.62, 1.35]);
    put(b, new SphereGeometry(0.07 * k, 8, 5), 0, 0.13 * k, 0.2 * k, swan ? body : 0x4d4335, [0.7, 0.7, 1.4]);
    b.rod(0, (swan ? 0.3 : 0.15) * k, -0.2 * k, 0.025 * k, (swan ? 0.36 : 0.12) * k, swan ? body : 0x2f5a3c, { ...nc, pitchDeg: swan ? -8 : -18 });
    put(b, new SphereGeometry(0.055 * k, 8, 6), 0, (swan ? 0.48 : 0.23) * k, -0.23 * k, swan ? body : 0x2c6141, [0.85, 0.9, 1.15]);
    b.box(0, (swan ? 0.465 : 0.215) * k, -0.315 * k, 0.035 * k, 0.02 * k, 0.08 * k, 0xd98a2b, nc);
    b.popFrame();
  }
}

// ---------------------------------------------------------------- the bridge

const SPAN = { z0: -9.2, z1: 5.4, half: 1.35, rise: 1.35 };

function bridge(b: StaticBuilder): void {
  const { z0, z1, half, rise } = SPAN;
  const n = 18;
  const mid = (z0 + z1) / 2;
  const reach = (z1 - z0) / 2;
  // A humpback: level at each end, steepest a quarter of the way over.
  const deck = (z: number) => 0.06 + rise * (0.5 + 0.5 * Math.cos(((z - mid) / reach) * Math.PI));
  const under = (z: number) => {
    const u = (z - mid) / 3.7;
    return Math.abs(u) < 1 ? 0.95 * Math.sqrt(1 - u * u) : -0.5;
  };
  const rand = mulberry32(17);
  const shade = (c: number, k = 0.14) => new Color(c).multiplyScalar(1 - k / 2 + rand() * k);
  for (let i = 0; i < n; i++) {
    const a = z0 + ((z1 - z0) * i) / n;
    const c = z0 + ((z1 - z0) * (i + 1)) / n;
    const z = (a + c) / 2;
    const ya = deck(a);
    const yc = deck(c);
    const y = (ya + yc) / 2;
    const pitchDeg = (-Math.atan2(yc - ya, c - a) * 180) / Math.PI;
    const len = Math.hypot(c - a, yc - ya) + 0.03;
    b.box(0, y - 0.08, z, half * 2, 0.16, len, shade(0x8e8776), { pitchDeg });
    // The underside of the arch.
    const [ua, uc] = [under(a), under(c)];
    if (ua > -0.4 || uc > -0.4) b.box(0, (Math.max(ua, -0.3) + Math.max(uc, -0.3)) / 2 + 0.08, z, half * 2 + 0.66, 0.2, Math.hypot(c - a, uc - ua) + 0.04, shade(STONE_DARK), { ...nc, pitchDeg: (-Math.atan2(Math.max(uc, -0.3) - Math.max(ua, -0.3), c - a) * 180) / Math.PI });
    for (const s of [-1, 1]) {
      const x = s * (half + 0.17);
      const low = Math.min(Math.max(under(a), under(c), under(z)) + 0.06, y - 0.3);
      // The side wall down to the arch, in courses, then the parapet and its coping.
      const top = Math.min(ya, yc) - 0.01;
      const rows = Math.max(1, Math.round((top - low) / 0.34));
      for (let r = 0; r < rows; r++) b.box(x, low + ((r + 0.5) * (top - low)) / rows, z, 0.34, (top - low) / rows - 0.012, c - a - 0.012 + (r % 2 ? 0.012 : 0), shade(STONE), nc);
      b.box(x, y + 0.36, z, 0.3, 0.72, len, shade(STONE), { pitchDeg });
      b.box(x, y + 0.77, z, 0.44, 0.12, len, shade(STONE_DARK, 0.08), { pitchDeg, collide: false });
    }
  }
  // The ring of wedge stones round the arch, both faces, and the keystone.
  for (const s of [-1, 1]) {
    for (let i = 0; i <= 24; i++) {
      const t = (i / 24) * Math.PI;
      const z = mid - Math.cos(t) * 3.82;
      const y = Math.sin(t) * 1.06;
      const key = i === 12;
      b.box(s * (half + 0.36), y + (key ? 0.05 : 0), z, 0.07, key ? 0.5 : 0.36, 0.36, shade(key ? STONE : STONE_DARK), { ...nc, pitchDeg: ((Math.atan2(Math.cos(t) * 1.06, Math.sin(t) * 3.82) * -180) / Math.PI) });
    }
    // Pillars at the ends.
    for (const z of [z0 - 0.1, z1 + 0.1]) {
      b.box(s * (half + 0.17), 0.55, z, 0.56, 1.3, 0.56, STONE);
      b.box(s * (half + 0.17), 1.25, z, 0.7, 0.12, 0.7, STONE_DARK, nc);
      put(b, new SphereGeometry(0.2, 12, 9), s * (half + 0.17), 1.5, z, STONE);
    }
  }
}

// ---------------------------------------------------------------- the bandstand

function bandstand(b: StaticBuilder, glow: StaticBuilder): void {
  const R = 3.5;
  const F = 0.75;
  const eight = (r0: number, r1: number, h: number) => new CylinderGeometry(r0, r1, h, 8, 1).rotateY(Math.PI / 8).toNonIndexed();
  const oct = (r0: number, r1: number, y: number, h: number, c: number) => {
    const g = eight(r0, r1, h);
    g.computeVertexNormals();
    put(b, g, 0, y + h / 2, 0, c);
  };
  oct(R + 0.1, R + 0.1, -0.3, F + 0.2, 0x8a4a38); // brick base
  oct(R + 0.28, R + 0.28, F - 0.1, 0.12, STONE);
  oct(R + 0.05, R + 0.05, F, 0.03, 0x9a7a54);
  b.collider(0, F / 2 - 0.1, 0, R * 1.85, F + 0.22, R * 0.8);
  b.collider(0, F / 2 - 0.1, 0, R * 0.8, F + 0.22, R * 1.85);
  b.collider(0, F / 2 - 0.1, 0, R * 1.42, F + 0.22, R * 1.42);
  const EAVE = F + 3.1;
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2;
    const x = Math.cos(a) * R * 0.95;
    const z = Math.sin(a) * R * 0.95;
    b.cylinder(x, F, z, 0.065, EAVE - F, 0xe8e2cf);
    b.cylinder(x, F, z, 0.12, 0.35, 0x1f5a44, nc);
    b.cylinder(x, EAVE - 0.4, z, 0.11, 0.12, 0xc9a24a, nc);
    // Between this post and the next: a frieze of ironwork under the eaves, and a railing (but for the steps).
    const a2 = ((i + 1.5) / 8) * Math.PI * 2;
    const x2 = Math.cos(a2) * R * 0.95;
    const z2 = Math.sin(a2) * R * 0.95;
    const len = Math.hypot(x2 - x, z2 - z);
    const yawDeg = (Math.atan2(-(z2 - z), x2 - x) * 180) / Math.PI;
    const mx = (x + x2) / 2;
    const mz = (z + z2) / 2;
    b.box(mx, EAVE - 0.06, mz, len, 0.12, 0.09, 0x1f5a44, { ...nc, yawDeg });
    b.box(mx, EAVE - 0.46, mz, len, 0.05, 0.05, 0x1f5a44, { ...nc, yawDeg });
    for (let k = 1; k < 9; k++) {
      const px = x + ((x2 - x) * k) / 9;
      const pz = z + ((z2 - z) * k) / 9;
      b.box(px, EAVE - 0.27, pz, 0.03, 0.36, 0.03, 0xe8e2cf, { ...nc, yawDeg: yawDeg + 45 });
    }
    // Curved brackets at the post heads.
    for (const [sx, dir] of [[x, 1], [x2, -1]] as const) {
      const sz = dir > 0 ? z : z2;
      b.box(sx + ((x2 - x) / len) * dir * 0.28, EAVE - 0.7, sz + ((z2 - z) / len) * dir * 0.28, 0.72, 0.05, 0.05, 0x1f5a44, { ...nc, yawDeg, rollDeg: dir * 45 });
    }
    if (i === 1) continue; // the way in, on the lake side
    for (const y of [F + 0.12, F + 0.95]) b.box(mx, y, mz, len, 0.05, 0.05, 0x1f5a44, { ...nc, yawDeg });
    for (let k = 1; k < 16; k++) b.box(x + ((x2 - x) * k) / 16, F + 0.53, z + ((z2 - z) * k) / 16, 0.025, 0.82, 0.025, 0x1f5a44, nc);
    b.collider(mx, F + 0.5, mz, len, 1, 0.08, { yawDeg, seeThrough: true });
  }
  // Steps up on the lake side.
  for (let i = 0; i < 4; i++) b.box(0, (F * (4 - i)) / 5 - 0.35, R * 0.92 + 0.3 + i * 0.32, 2.3, 0.7, 0.34, i % 2 ? STONE : 0xa9a08c);
  // The roof: a bell-shaped sweep of lead up to a lantern and a gilt finial.
  const curve: [number, number][] = [[R + 0.75, 0], [R + 0.15, 0.28], [2.5, 0.72], [1.55, 1.35], [0.95, 2.0], [0.72, 2.3]];
  for (let i = 0; i < curve.length - 1; i++) oct(curve[i + 1]![0], curve[i]![0], EAVE + curve[i]![1], curve[i + 1]![1] - curve[i]![1], i % 2 ? LEAD : 0x66757a);
  oct(R + 0.78, R + 0.78, EAVE - 0.05, 0.1, 0xe8e2cf);
  oct(0.55, 0.55, EAVE + 2.3, 0.6, 0xe8e2cf);
  oct(0.05, 0.85, EAVE + 2.9, 0.75, LEAD);
  put(b, new SphereGeometry(0.14, 10, 8), 0, EAVE + 3.75, 0, 0xd2a83e);
  b.cylinder(0, EAVE + 3.8, 0, 0.025, 0.7, 0xd2a83e, nc);
  // White boards inside, and a light in the middle.
  put(glow, new CylinderGeometry(R + 0.5, R + 0.5, 0.03, 8, 1).rotateY(Math.PI / 8), 0, EAVE - 0.03, 0, 0xa09a88);
  glow.cylinder(0, EAVE - 0.28, 0, 0.2, 0.2, 0xffe2a8, nc);
  b.collider(0, EAVE + 0.3, 0, R * 1.9, 0.6, R * 1.5);
  b.collider(0, EAVE + 1.2, 0, 3.4, 1.4, 3.4);
}

// ---------------------------------------------------------------- the play area

function playground(b: StaticBuilder): void {
  const X = -9;
  const Z = 14.2;
  const at = (x: number, z: number, yaw = 0) => b.pushFrame(X + x, 0.09, Z + z, yaw);
  // Low fence round it, red and blue, open on the lake side.
  const [hx, hz] = [9.2, 4.3];
  const rail = (x0: number, z0: number, x1: number, z1: number) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const along = x1 !== x0;
    const [mx, mz] = [(x0 + x1) / 2, (z0 + z1) / 2];
    for (const y of [0.18, 0.85]) b.box(X + mx, y, Z + mz, along ? len : 0.04, 0.05, along ? 0.04 : len, 0x2c5aa0, nc);
    const n = Math.round(len / 0.22);
    for (let i = 0; i <= n; i++) b.box(X + x0 + ((x1 - x0) * i) / n, 0.52, Z + z0 + ((z1 - z0) * i) / n, 0.035, 0.95, 0.035, i % 9 === 0 ? 0xc93a2e : i % 3 ? 0x2c5aa0 : 0xe8b52c, nc);
    b.collider(X + mx, 0.5, Z + mz, along ? len : 0.08, 1, along ? 0.08 : len, { seeThrough: true });
  };
  rail(-hx, hz, hx, hz);
  rail(-hx, -hz, -hx, hz);
  rail(-hx, -hz, hx, -hz);
  // The way in, on the side by the bridge.
  rail(hx, -0.6, hx, hz);
  rail(hx, -hz, hx, -2.8);

  // Swings: two A-frames and a bar, three seats hung at different points of the swing.
  at(-5, 1.6);
  for (const x of [-2.6, 2.6]) for (const s of [-1, 1]) b.rod(x, 1.3, s * 0.62, 0.055, 2.85, 0xc93a2e, { pitchDeg: s * -25 });
  b.rod(0, 2.58, 0, 0.06, 5.5, 0xc93a2e, { rollDeg: 90 });
  [[-1.6, 12], [0, -3], [1.6, -16]].forEach(([x, deg]) => {
    const a = (deg! * Math.PI) / 180;
    const L = 2.05;
    for (const s of [-0.22, 0.22]) b.rod(x! + s, 2.55 - (Math.cos(a) * L) / 2, (Math.sin(a) * L) / 2, 0.012, L, 0x8d9298, { ...nc, pitchDeg: -deg! });
    b.box(x!, 2.55 - Math.cos(a) * L, Math.sin(a) * L, 0.52, 0.04, 0.24, 0x23262a, { ...nc, pitchDeg: -deg! });
  });
  b.popFrame();

  // The big frame: two roofed towers with a rope bridge between them, a slide off one end and a climbing wall.
  at(3.6, 1.2);
  const tower = (x: number, y: number, roof: number) => {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(x + sx * 0.75, (y + 2) / 2, sz * 0.75, 0.12, y + 2, 0.12, 0x9a6b3f);
    b.box(x, y, 0, 1.6, 0.1, 1.6, WOOD);
    b.pushFrame(x, 0, 0);
    b.prism(0, y + 2, 0, 1.95, 1.95, 0.9, roof);
    b.popFrame();
  };
  tower(-1.9, 1.5, 0xc93a2e);
  tower(1.9, 1.5, 0x2c5aa0);
  for (let i = 0; i < 9; i++) b.box(-0.95 + i * 0.238, 1.5 - 0.22 * Math.sin((i / 8) * Math.PI), 0, 0.17, 0.05, 1.0, WOOD);
  for (const s of [-1, 1]) for (let i = 0; i < 8; i++) b.box(-0.83 + i * 0.238, 2.2 - 0.18 * Math.sin(((i + 0.5) / 8) * Math.PI), s * 0.55, 0.24, 0.035, 0.035, 0xd8c79a, nc);
  // Panels closing the towers' backs.
  b.box(-1.9, 2.0, 0.76, 1.4, 0.9, 0.06, 0xe8b52c);
  b.box(1.9, 2.0, 0.76, 1.4, 0.9, 0.06, 0x3f9a58);
  // Slide off the east tower.
  const deg = (Math.atan2(1.45, 2.9) * 180) / Math.PI;
  b.box(4.15, 0.82, 0, 3.25, 0.05, 0.62, 0x4aa3d8, { rollDeg: -deg });
  for (const s of [-1, 1]) b.box(4.15, 0.92, s * 0.33, 3.25, 0.24, 0.05, 0xe8b52c, { ...nc, rollDeg: -deg });
  // Climbing wall up the west tower, with holds.
  b.box(-2.95, 0.75, 0, 1.6, 0.08, 1.4, 0xb98a55, { rollDeg: 62 });
  for (let i = 0; i < 9; i++) b.box(-3.26 + (i % 3) * 0.28, 0.42 + (i % 3) * 0.44, -0.45 + Math.floor(i / 3) * 0.45, 0.13, 0.13, 0.13, [0xc93a2e, 0xe8b52c, 0x3f9a58][i % 3]!, nc);
  b.popFrame();

  // Roundabout and a pair of springers.
  at(-0.9, -2.5);
  b.cylinder(0, 0.12, 0, 1.15, 0.09, 0x3f9a58);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    b.rod(Math.cos(a) * 0.95, 0.6, Math.sin(a) * 0.95, 0.025, 0.85, 0xe8b52c, nc);
    b.rod(Math.cos(a) * 0.48, 1.0, Math.sin(a) * 0.48, 0.025, 0.96, 0xe8b52c, { ...nc, rollDeg: 90, yawDeg: (-a * 180) / Math.PI });
  }
  b.popFrame();
  for (const [x, z, c] of [[-6.4, -2.6, 0xc93a2e], [-4.4, -2.4, 0x2c5aa0]] as const) {
    at(x, z, 25);
    b.cylinder(0, 0, 0, 0.11, 0.42, 0x2a2d30, nc);
    // A little horse on a coil spring.
    for (let k = 0; k < 5; k++) b.cylinder(0, 0.04 + k * 0.075, 0, 0.13, 0.03, 0x9aa0a6, nc);
    put(b, new SphereGeometry(0.3, 14, 10), 0, 0.68, 0.02, c, [0.55, 0.72, 1.45]);
    b.rod(0, 0.92, -0.38, 0.09, 0.5, c, { ...nc, pitchDeg: -28 });
    put(b, new SphereGeometry(0.15, 12, 9), 0, 1.13, -0.55, c, [0.75, 0.85, 1.4]);
    for (const s of [-1, 1]) b.rod(s * 0.06, 1.3, -0.46, 0.025, 0.12, 0xf2efe4, nc);
    put(b, new SphereGeometry(0.16, 10, 8), 0, 0.88, 0.1, 0x23262a, [0.9, 0.35, 1.2]);
    put(b, new SphereGeometry(0.1, 8, 6), 0, 0.8, 0.48, 0xf2efe4, [0.6, 1.3, 0.9]);
    b.rod(0, 1.0, -0.36, 0.02, 0.46, 0x23262a, { ...nc, rollDeg: 90 });
    b.collider(0, 0.6, 0, 0.35, 1.1, 1);
    b.popFrame();
  }
}

// ---------------------------------------------------------------- railings, benches, flower beds

function railings(b: StaticBuilder): void {
  const { x0, x1, z0, z1 } = EDGE;
  /** Along one side from a to c, broken by gaps [from, to] where the gates are. */
  const side = (along: 'x' | 'z', at: number, a: number, c: number, gaps: [number, number][]) => {
    const put1 = (p: number, y: number, len: number, h: number, t: number, col: number, opts = {}) =>
      along === 'x' ? b.box(p, y, at, len, h, t, col, opts) : b.box(at, y, p, t, h, len, col, opts);
    const stops = [a, ...gaps.flat(), c];
    for (let i = 0; i < stops.length; i += 2) {
      const [p, q] = [stops[i]!, stops[i + 1]!];
      put1((p + q) / 2, 0.16, q - p, 0.42, 0.34, 0x8a5040); // low brick wall, stone coping
      put1((p + q) / 2, 0.41, q - p, 0.08, 0.42, STONE, nc);
      for (const y of [0.62, 1.38]) put1((p + q) / 2, y, q - p, 0.045, 0.045, IRON, nc);
      if (along === 'x') b.collider((p + q) / 2, 0.95, at, q - p, 1.1, 0.08, { seeThrough: true });
      else b.collider(at, 0.95, (p + q) / 2, 0.08, 1.1, q - p, { seeThrough: true });
      const n = Math.round((q - p) / 0.24);
      for (let k = 0; k <= n; k++) {
        const s = p + ((q - p) * k) / n;
        const post = k % 13 === 0;
        put1(s, post ? 1.02 : 0.99, post ? 0.08 : 0.024, post ? 1.2 : 1.12, post ? 0.08 : 0.024, IRON, nc);
      }
      for (const e of [p, q]) {
        const inner = gaps.some((g) => g.includes(e));
        put1(e, inner ? 0.95 : 0.8, 0.6, inner ? 1.95 : 1.65, 0.6, 0x8a5040);
        put1(e, inner ? 1.98 : 1.68, 0.76, 0.14, 0.76, STONE, nc);
        const w = along === 'x' ? [e, at] : [at, e];
        if (inner) put(b, new SphereGeometry(0.21, 12, 9), w[0]!, 2.24, w[1]!, STONE);
      }
    }
  };
  side('x', z0, x0, x1, [[-7.6, -4.4]]);
  side('x', z1, x0, x1, []);
  shrubs(b);
  side('z', x0, z0, z1, []);
  side('z', x1, z0, z1, [[-3, 1]]);
}

function faceted(g: BufferGeometry): BufferGeometry {
  g.computeVertexNormals(); // (each face has its own corners, so it comes out flat like the trees)
  return g;
}

/** Rounded shrubs up the bank behind the play area, under the police station's yard. */
function shrubs(b: StaticBuilder): void {
  const rand = mulberry32(404);
  // A stone wall holding the foot of it.
  for (let i = 0; i < 42; i++) {
    const x = -26 + (i + 0.5) * 1.2;
    for (let r = 0; r < 4; r++) b.box(x + (r % 2 ? 0.3 : 0), 0.28 + r * 0.55, 22.4 + r * 0.09, 1.19, 0.54, 0.6, new Color(rand() < 0.15 ? STONE_DARK : STONE).multiplyScalar(0.82 + rand() * 0.24), r ? nc : {});
    b.box(x, 2.27, 22.62, 1.2, 0.12, 0.8, new Color(STONE_DARK).multiplyScalar(0.92 + rand() * 0.14), nc);
  }
  b.collider(-0.8, 1.2, 22.5, 50.4, 2.3, 0.7);
  for (let i = 0; i < 60; i++) {
    const x = -25 + (i * 49) / 60 + rand() * 0.8;
    const z = 23.6 + rand() * 2.8;
    const at = b.toWorld(x, 0, z);
    const r = 0.55 + rand() * 0.6;
    const green = [0x39591f, 0x4b6e2b, 0x2f4d24, 0x5a7434][Math.floor(rand() * 4)]!;
    for (let k = 0; k < 3; k++) put(b, faceted(new IcosahedronGeometry(r * (1 - k * 0.2), 1)), x + (rand() - 0.5) * r, drawnHeight(at.x, at.z) - at.y + k * 0.1 - r * 0.2, z + (rand() - 0.5) * r, green, [1, 0.8, 1], rand() * 3);
  }
}

/** The benches round the water: x and z from the park's middle, and which way they face (at the lake). */
export const PARK_BENCHES: [number, number, number][] = [3, 7, 14, 17, 24, 31, 35].map((i): [number, number, number] => {
  const [wx, wz] = shoreRing(4.1, 40)[i]!;
  const [ix, iz] = shoreRing(0, 40)[i]!;
  return [wx - PARK.x, wz - PARK.z, (Math.atan2(ix - wx, -(iz - wz)) * 180) / Math.PI];
}).filter(([x, z]) => !(z > 9 && x < 1.2)); // (none where the play area's fence comes up to the path)

function furniture(b: StaticBuilder): void {
  // Benches round the water, facing it.
  for (const [x, z, face] of PARK_BENCHES) {
    b.pushFrame(x, 0, z, face);
    bench(b);
    b.popFrame();
  }
  // Round and long flower beds: a stone rim, dark soil and drifts of colour.
  bed(b, 9.5, -17.5, 3.0, 1.9, 5);
  bed(b, 16.8, -13.6, 1.5, 1.5, 9);
  bed(b, 12, 15, 3.4, 2.0, 11);
  bed(b, 19, 9.8, 1.6, 2.4, 23);
  for (const [x, z] of [[2, -12], [18.8, -4.6], [-12.6, 9.3], [5.6, 13]] as const) addBin(b, x, 0, z, 'litter', 0x1d3f2e, 0x14251d);
}

function bench(b: StaticBuilder): void {
  for (const s of [-0.75, 0.75]) {
    b.box(s, 0.22, 0, 0.06, 0.44, 0.46, IRON, nc);
    b.box(s, 0.66, 0.24, 0.06, 0.5, 0.06, IRON, { ...nc, pitchDeg: 12 });
    b.box(s, 0.62, -0.04, 0.06, 0.05, 0.5, IRON, nc);
  }
  for (let i = 0; i < 4; i++) b.box(0, 0.45, -0.17 + i * 0.125, 1.8, 0.04, 0.1, WOOD, nc);
  for (let i = 0; i < 3; i++) b.box(0, 0.62 + i * 0.13, 0.235 + i * 0.03, 1.8, 0.1, 0.035, WOOD, { ...nc, pitchDeg: 12 });
  b.collider(0, 0.24, 0, 1.8, 0.48, 0.5);
  b.collider(0, 0.7, 0.27, 1.8, 0.5, 0.08);
}

function bed(b: StaticBuilder, x: number, z: number, rx: number, rz: number, seed: number): void {
  const rand = mulberry32(seed);
  const n = 26;
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n) * Math.PI * 2;
    const len = Math.hypot(Math.sin(a) * rx, Math.cos(a) * rz) * ((Math.PI * 2) / n) + 0.03;
    b.box(x + Math.cos(a) * rx, 0.1, z + Math.sin(a) * rz, len, 0.26, 0.18, new Color(STONE).multiplyScalar(0.88 + rand() * 0.18), { ...nc, yawDeg: (Math.atan2(-Math.cos(a) * rz, -Math.sin(a) * rx) * 180) / Math.PI });
  }
  const soil = new CylinderGeometry(1, 1, 0.16, 26);
  put(b, soil, x, 0.12, z, 0x4a3526, [rx, 1, rz]);
  b.collider(x, 0.12, z, rx * 1.7, 0.28, rz * 1.7);
  const drifts = [0xd8433c, 0xf0c03a, 0xe67fae, 0xf3efe2, 0x8a5bc0];
  const from = Math.floor(rand() * drifts.length);
  for (let i = 0; i < rx * rz * 26; i++) {
    const r = Math.sqrt(rand()) * 0.9;
    const a = rand() * Math.PI * 2;
    // Rings of colour, a tall clump in the middle.
    const band = Math.floor(r * 3.2);
    const h = 0.18 + (1 - r) * 0.4 + rand() * 0.1;
    const [px, pz] = [x + Math.cos(a) * r * rx, z + Math.sin(a) * r * rz];
    const leaf = new CylinderGeometry(0.02, 0.11, h, 5, 1, true);
    put(b, leaf, px, 0.2 + h / 2, pz, rand() < 0.5 ? 0x4f7a36 : 0x3f6a2c);
    const head = new SphereGeometry(0.075 + rand() * 0.03, 5, 3);
    put(b, head, px, 0.22 + h, pz, drifts[(from + band) % drifts.length]!, [1, 0.65, 1]);
  }
}

/** World spots for the park's lamps (they stand like street lamps round the paths). */
export const PARK_LAMPS: [number, number, number][] = [[PARK.x - 21.8, PARK.z + 4, 90], [PARK.x + 20.6, PARK.z + 5.5, 270], [PARK.x + 3.4, PARK.z - 14, 270], [PARK.x + 5.4, PARK.z + 11.5, 270], [PARK.x - 20.5, PARK.z - 14, 120]];
