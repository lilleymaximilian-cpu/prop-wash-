import {
  BoxGeometry,
  CapsuleGeometry,
  CircleGeometry,
  CylinderGeometry,
  Color,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  RingGeometry,
  TorusGeometry,
  Vector3,
  type BufferGeometry,
  type Material,
  type Texture,
} from 'three';
import { BufferGeometry as Geometry } from 'three';
import { SHADOW_LAYER } from '../world/sky';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { ExtrudeGeometry, Matrix4, Path, Shape } from 'three';
import { BARRELS, FINISHES, LASERS, RETICLES, loadoutKey, MAGS, OPTICS, magRounds as roundsIn, type FinishId, type LaserId, type Loadout, type ReticleId, type StockId, type WeaponId, TORCHES } from './loadout';

/*
 * An AR-15-pattern carbine, built to look the business up close, set up as
 * chosen in the Armoury (strike/loadout.ts): one of five sights (holographic,
 * micro red dot, 3× prism scope, 8× long scope or iron sights), a muzzle
 * brake, suppressor or flash hider, a 30 or 40-round magazine or a 60-round
 * drum, a vertical, angled or no foregrip, and the furniture in one of five
 * finishes. Always there: an anodised receiver set, a free-float octagonal
 * M-LOK handguard with a full top rail, a laser unit and a weapon light. No
 * makers' markings: it's generic.
 *
 * Model space, metres: the trigger is at the origin, the muzzle points along
 * −Z, +Y is up and +X is the right-hand side. Points of interest (muzzle,
 * ejection port, laser emitter, the sight) are empty Object3Ds on the group.
 */

interface Paint {
  metal: MeshStandardMaterial;
  guard: MeshStandardMaterial;
  furniture: MeshStandardMaterial;
  furnitureDark: MeshStandardMaterial;
}
const paints = new Map<FinishId, Paint>();
function paintFor(id: FinishId): Paint {
  let p = paints.get(id);
  if (!p) {
    const f = FINISHES[id];
    p = {
      // Hard-anodised aluminium and phosphated steel: a touch lifted off pure black so the
      // shapes read, with a satin sheen that catches the light along every bevel.
      metal: new MeshStandardMaterial({ color: new Color(f.metal).lerp(new Color(0x3a3d42), 0.12), metalness: 0.78, roughness: 0.38 }),
      guard: new MeshStandardMaterial({ color: f.guard, metalness: 0.75, roughness: 0.34 }),
      // Glass-filled polymer: matte, but not dead.
      furniture: new MeshStandardMaterial({ color: f.colour, metalness: 0.0, roughness: 0.62 }),
      furnitureDark: new MeshStandardMaterial({ color: f.dark, metalness: 0.0, roughness: 0.72 }),
    };
    paints.set(id, p);
    for (const m of Object.values(p)) lit(m);
  }
  return p;
}

/**
 * Reflections for the gun: metal with nothing to reflect looks flat black,
 * so every gun material picks up a soft studio environment (set once from
 * the game), turned down at night.
 */
let envMap: Texture | null = null;
let envLevel = 1;
const litMaterials = new Set<MeshStandardMaterial>();
export function lit(m: MeshStandardMaterial): void {
  if (!litMaterials.has(m)) surface(m);
  litMaterials.add(m);
  m.envMap = envMap;
  m.envMapIntensity = envLevel * (m.metalness > 0.3 ? 0.95 : 0.45) * ((m.userData.envScale as number | undefined) ?? 1);
  m.needsUpdate = true;
}

/**
 * Surface finish in the shader, so it needs no UVs: a fine bead-blast grain
 * (metal) or stipple (polymer, rubber, gloves) as a bump and a roughness
 * mottle, both fading out once the grain is smaller than a pixel, and on
 * metal the rounded-over edges worn bright where hands and kit rub.
 */
const SURFACE_GLSL = `
varying vec3 vObjPos;
float sHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float sNoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(sHash(i), sHash(i + vec3(1, 0, 0)), f.x), mix(sHash(i + vec3(0, 1, 0)), sHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(sHash(i + vec3(0, 0, 1)), sHash(i + vec3(1, 0, 1)), f.x), mix(sHash(i + vec3(0, 1, 1)), sHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
vec3 sBump(vec3 pos, vec3 n, float h, float fd) {
  vec3 sx = dFdx(pos); vec3 sy = dFdy(pos);
  vec3 r1 = cross(sy, n); vec3 r2 = cross(n, sx);
  float det = dot(sx, r1) * fd;
  vec3 grad = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  return normalize(abs(det) * n - grad);
}
`;
function surface(m: MeshStandardMaterial): void {
  if (m.transparent || m.metalness === 0 && m.roughness >= 1) return;
  const metal = m.metalness > 0.3;
  const grain = metal ? 900 : 520; // cycles per metre
  const bump = metal ? 0.1 : 0.45;
  const wear = metal ? 1 : 0.35;
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec3 vObjPos;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvObjPos = position;');
    sh.fragmentShader = SURFACE_GLSL + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        float sFine = clamp(1.6 - length(fwidth(vObjPos)) * ${grain.toFixed(1)}, 0.0, 1.0);
        float sMot = sNoise(vObjPos * 60.0) * 0.6 + sNoise(vObjPos * 190.0) * 0.4;
        float sEdge = smoothstep(0.18, 0.55, length(fwidth(vNormal))) * ${wear.toFixed(2)};
        sEdge *= 0.55 + 0.45 * sNoise(vObjPos * 140.0);
        diffuseColor.rgb = mix(diffuseColor.rgb * (0.97 + 0.06 * sMot), mix(diffuseColor.rgb, vec3(0.62, 0.63, 0.65), 0.55), sEdge);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor * (0.78 + 0.44 * sMot) - sEdge * 0.18, 0.06, 1.0);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        float sH = (sNoise(vObjPos * ${grain.toFixed(1)}) * 0.7 + sNoise(vObjPos * ${(grain * 2.3).toFixed(1)}) * 0.3) * ${(bump * 0.0006).toFixed(6)} * sFine;
        normal = sBump(-vViewPosition, normal, sH, faceDirection);`);
  };
  m.customProgramCacheKey = () => `gunsurf${grain}`;
}

/** Give the guns their reflections (`level` 1 by day, low at night). */
export function setGunEnvironment(tex: Texture | null, level: number): void {
  envMap = tex;
  envLevel = level;
  for (const m of litMaterials) lit(m);
}

const rubber = new MeshStandardMaterial({ color: 0x121212, metalness: 0, roughness: 0.95 });
const bronze = new MeshStandardMaterial({ color: 0x8a6634, metalness: 0.6, roughness: 0.32 });
const brass = new MeshStandardMaterial({ color: 0xc9a24a, metalness: 0.6, roughness: 0.3 });
const gold = new MeshStandardMaterial({ color: 0xc19a3e, metalness: 0.6, roughness: 0.3 });
const slot = new MeshStandardMaterial({ color: 0x08090a, metalness: 0, roughness: 1 });
const can = new MeshStandardMaterial({ color: 0x2b2d30, metalness: 0.5, roughness: 0.5 });
const optic = new MeshStandardMaterial({ color: 0x0d0e0f, metalness: 0.25, roughness: 0.62 }); // matte black anodised, not shiny grey
optic.userData.envScale = 0.2; // the studio reflections grey it out when it's right in front of the eye
/** Inside of an open sight tube, seen when looking through it. */
const opticInner = new MeshStandardMaterial({ color: 0x0c0c0d, metalness: 0.3, roughness: 0.6, side: DoubleSide });
const opticGrey = new MeshStandardMaterial({ color: 0x3a3d42, metalness: 0.5, roughness: 0.35 });
/** Sight glass: barely tinted, with a faint blue coating, so the view through it stays clear. */
const glass = new MeshStandardMaterial({ color: 0x9fd0ff, metalness: 0.2, roughness: 0.02, transparent: true, opacity: 0.07, depthWrite: false });
const scopeLens = new MeshStandardMaterial({ color: 0x2a5a8a, metalness: 0.6, roughness: 0.05, transparent: true, opacity: 0.55, depthWrite: false });
/** Each reticle colour's glowing pieces: the sharp lines and the soft halo round them. */
const RETICLE_MATS = Object.fromEntries(
  (Object.keys(RETICLES) as ReticleId[]).map((id) => [
    id,
    [
      new MeshBasicMaterial({ color: RETICLES[id].colour, toneMapped: false }),
      new MeshBasicMaterial({ color: RETICLES[id].colour, toneMapped: false, transparent: true, opacity: 0.07, depthWrite: false }),
    ],
  ]),
) as Record<ReticleId, [MeshBasicMaterial, MeshBasicMaterial]>;
/** The reticle being built right now (set at the start of buildRifle). */
let reticle = RETICLE_MATS.red[0];
let reticleGlow = RETICLE_MATS.red[1];
/** The stock being built right now: 'std' keeps each gun's own. */
let stockPick: StockId = 'std';
const lens = new MeshBasicMaterial({ color: 0xfff3d0, toneMapped: false });
/** The laser emitter's lens, lit in the beam's colour. */
const LASER_LENS = Object.fromEntries(
  (Object.keys(LASERS) as LaserId[]).filter((id) => id !== 'off').map((id) => [id, new MeshBasicMaterial({ color: LASERS[id].colour, toneMapped: false })]),
) as Partial<Record<LaserId, MeshBasicMaterial>>;
const laserLens = LASER_LENS.on!;
/** First-person kit, matching the special-ops pilot (strike/pilot.ts): black and charcoal sleeves. */
const glove = new MeshStandardMaterial({ color: 0x2c2d2b, metalness: 0, roughness: 0.9 });
const gloveDark = new MeshStandardMaterial({ color: 0x1a1b1a, metalness: 0, roughness: 0.8 });
/** Moulded hard-knuckle shells and finger pads on the tactical gloves. */
const gloveArmour = new MeshStandardMaterial({ color: 0x3b3e40, metalness: 0.1, roughness: 0.45 });
/** Grippy synthetic-leather palm and fingertips. */
const glovePalm = new MeshStandardMaterial({ color: 0x5a5245, metalness: 0, roughness: 0.75 });
const sleeve = new MeshStandardMaterial({ color: 0x2a2d31, metalness: 0, roughness: 0.95 });
const sleeveDark = new MeshStandardMaterial({ color: 0x1c1e21, metalness: 0, roughness: 0.95 });
/** First-person sleeves to match what the player's wearing: the arctic smock's white, recon's tan, or black. */
export function setSleeves(outfit: string): void {
  sleeve.color.set(outfit === 'arctic' ? 0x7c858d : outfit === 'recon' ? 0x665c45 : 0x2a2d31);
  sleeveDark.color.set(outfit === 'arctic' ? 0x434b52 : outfit === 'recon' ? 0x3f3626 : 0x1c1e21);
}
const watch = new MeshStandardMaterial({ color: 0x15161a, metalness: 0.3, roughness: 0.5 });
const whiteDot = new MeshBasicMaterial({ color: 0xd8ffd0, toneMapped: false });
for (const m of [rubber, bronze, brass, gold, slot, can, optic, opticInner, opticGrey, glass, scopeLens, glove, gloveDark, gloveArmour, glovePalm, sleeve, sleeveDark, watch]) lit(m);

/** Points on the rifle the game needs, in model space. */
export interface RifleParts {
  group: Group;
  muzzle: Object3D;
  port: Object3D;
  laser: Object3D;
  /** Centre of the sight picture: put the eye behind this to aim down the sight. */
  sight: Object3D;
  /** The magazine, which drops out and goes back in when reloading. */
  mag: Group;
  /** First person: the left hand and sleeve (moved off the foregrip to change magazines), or null. */
  leftHand: Group | null;
  /** Where the left hand rests on the foregrip, model space. */
  handRest: Vector3;
  /** Where the magazine sits in the magwell, model space. */
  magRest: Vector3;
}

/**
 * Where each gun's parts are, model space (m, along Z; the trigger is at 0):
 * the end of the barrel, the front of the handguard (the laser and light sit
 * just behind it, the front iron sight on it), where the left hand holds on,
 * and where the magazine seats.
 */
interface Frame {
  barrelEnd: number;
  guardFront: number;
  hand: number;
  magRest: [number, number, number];
}
const FRAMES: Record<WeaponId, Frame> = {
  carbine: { barrelEnd: -0.65, guardFront: -0.51, hand: -0.34, magRest: [0, -0.03, -0.06] },
  smg: { barrelEnd: -0.345, guardFront: -0.272, hand: -0.213, magRest: [0, -0.105, -0.106] },
  shotgun: { barrelEnd: -0.8, guardFront: -0.5, hand: -0.36, magRest: [0, -0.035, -0.07] },
  battle: { barrelEnd: -0.81, guardFront: -0.58, hand: -0.38, magRest: [0, -0.03, -0.065] },
  lmg: { barrelEnd: -0.85, guardFront: -0.5, hand: -0.36, magRest: [0, -0.035, -0.08] },
  sniper: { barrelEnd: -0.92, guardFront: -0.56, hand: -0.38, magRest: [0, -0.03, -0.05] },
  launcher: { barrelEnd: -0.78, guardFront: -0.5, hand: -0.34, magRest: [0, -0.07, -0.12] },
};
/** The launcher's tube: its axis height and radius (model space). */
const TUBE_Y = 0.004;
const TUBE_R = 0.056;

/** Ejection port, model space. */
const PORT_AT = [0.03, 0.036, 0] as const;
/** The SMG's is well forward, over the magazine. */
const portOf = (l: Loadout): readonly [number, number, number] => (l.gun === 'smg' ? [0.03, 0.05, -0.137] : PORT_AT);
/** How far out to the side the weapon light (right) and laser (left) sit. */
function sideMount(l: Loadout): number {
  return l.gun === 'launcher' ? 0.072 : l.gun === 'shotgun' ? 0.052 : l.gun === 'lmg' ? 0.056 : 0.046;
}
/** How far behind the front of the handguard the laser and light sit (close up on the SMG, clear of its ejection port). */
const lightBack = (l: Loadout): number => (l.gun === 'smg' ? 0.045 : 0.08);
/** The laser emitter, on the left of the handguard near its front (clear of the sight picture). */
export function laserAt(l: Loadout): [number, number, number] {
  if (l.gun === 'carbine') return [-0.007, 0.087, FRAMES.carbine.guardFront + 0.026];
  return [-sideMount(l) + 0.004, 0.038, FRAMES[l.gun].guardFront + lightBack(l) - 0.0405];
}
/** The gun's frame with the chosen barrel: a long barrel reaches further out of the handguard, a short one less (never inside it). */
function frameFor(l: Loadout): Frame {
  const f = FRAMES[l.gun];
  if (l.gun === 'launcher') return f;
  return { ...f, barrelEnd: Math.min(f.barrelEnd - BARRELS[l.barrel].length, f.guardFront - 0.06) };
}
/** Where rounds leave the gun for each muzzle device. */
export function muzzleAt(l: Loadout): [number, number, number] {
  const e = frameFor(l).barrelEnd;
  if (l.gun === 'launcher') return [0, TUBE_Y, e - 0.02];
  const bigBrake = l.muzzle === 'brake' && (l.gun === 'sniper' || l.gun === 'battle');
  return [0, 0.03, e + (l.muzzle === 'suppressor' ? -0.18 : l.muzzle === 'flash' ? -0.05 : bigBrake ? -0.072 : -0.06)];
}

/**
 * A box with its edges rounded off (real parts are machined or moulded, never
 * knife-edged): the radius scales with the part, so big pieces get a soft
 * highlight along each edge and tiny ones stay plain boxes.
 */
function boxGeo(w: number, h: number, d: number): BufferGeometry {
  const small = Math.min(w, h, d);
  if (small < 0.0045) return new BoxGeometry(w, h, d);
  const r = Math.min(0.004, small * 0.22);
  return new RoundedBoxGeometry(w, h, d, small > 0.02 ? 2 : 1, r);
}

function box(g: Object3D, mat: Material, w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): Mesh {
  const m = new Mesh(boxGeo(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  g.add(m);
  return m;
}

/** A box spanning z0..z1 (either order). */
const span = (g: Object3D, mat: Material, w: number, h: number, x: number, y: number, z0: number, z1: number, rx = 0): Mesh =>
  box(g, mat, w, h, Math.abs(z1 - z0), x, y, (z0 + z1) / 2, rx);

/**
 * A side profile (points as [z, y] in model space, going round the outline;
 * `['q', cz, cy, z, y]` curves through a control point) extruded `w` wide
 * across the gun and centred on `x`, with its edges rounded over by `bevel`.
 * `holes` cut through it (a trigger guard's loop, a skeleton stock's windows).
 */
type ProfilePt = [number, number] | ['q', number, number, number, number];
function outline(path: Path, pts: ProfilePt[]): void {
  pts.forEach((pt, i) => {
    if (pt[0] === 'q') path.quadraticCurveTo(pt[1], pt[2], pt[3], pt[4]);
    else if (i === 0) path.moveTo(pt[0], pt[1]);
    else path.lineTo(pt[0], pt[1]);
  });
}
const SWAP = new Matrix4().set(0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1);
function profile(g: Object3D, mat: Material, pts: ProfilePt[], w: number, x = 0, bevel = 0.003, holes: ProfilePt[][] = []): Mesh {
  const shape = new Shape();
  outline(shape, pts);
  for (const h of holes) {
    const hole = new Path();
    outline(hole, h);
    shape.holes.push(hole);
  }
  const b = Math.min(bevel, w * 0.3);
  const geo = new ExtrudeGeometry(shape, { depth: Math.max(0.0005, w - 2 * b), bevelEnabled: b > 0, bevelThickness: b, bevelSize: b * 0.9, bevelSegments: 2, curveSegments: 6 });
  geo.applyMatrix4(SWAP);
  geo.translate(x + (w - 2 * b) / 2, 0, 0);
  const m = new Mesh(geo, mat);
  m.castShadow = true;
  g.add(m);
  return m;
}

/**
 * A cross-section (points as [x, y], round the outline) run along the gun from
 * z0 to z1 with its ends rounded over: handguards, sight hoods, foregrips.
 */
function section(g: Object3D, mat: Material, pts: ProfilePt[], z0: number, z1: number, bevel = 0.002, holes: ProfilePt[][] = []): Mesh {
  const shape = new Shape();
  outline(shape, pts);
  for (const h of holes) {
    const hole = new Path();
    outline(hole, h);
    shape.holes.push(hole);
  }
  const len = Math.abs(z1 - z0);
  const b = Math.min(bevel, len * 0.3);
  const geo = new ExtrudeGeometry(shape, { depth: Math.max(0.0005, len - 2 * b), bevelEnabled: b > 0, bevelThickness: b, bevelSize: b * 0.8, bevelSegments: 1, curveSegments: 4 });
  geo.translate(0, 0, Math.min(z0, z1) + b);
  const m = new Mesh(geo, mat);
  m.castShadow = true;
  g.add(m);
  return m;
}

/** A regular polygon's outline (`n` sides, radius `r` to the corners, a flat on top), centred on (cx, cy). */
function polygon(n: number, r: number, cx = 0, cy = 0): ProfilePt[] {
  const pts: ProfilePt[] = [];
  for (let i = 0; i < n; i++) {
    const a = Math.PI / 2 + Math.PI / n + (i / n) * Math.PI * 2;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return pts;
}

/** A rectangle's outline with rounded corners. */
function rounded(w: number, h: number, r: number, cx = 0, cy = 0): ProfilePt[] {
  const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2;
  return [[x0 + r, y0], [x1 - r, y0], ['q', x1, y0, x1, y0 + r], [x1, y1 - r], ['q', x1, y1, x1 - r, y1], [x0 + r, y1], ['q', x0, y1, x0, y1 - r], [x0, y0 + r], ['q', x0, y0, x0 + r, y0]];
}

/** A cylinder lying along Z. */
function tube(g: Object3D, mat: Material, r: number, len: number, x: number, y: number, z: number, sides = 14, r2 = r, open = false): Mesh {
  const m = new Mesh(new CylinderGeometry(r, r2, len, sides, 1, open), mat);
  m.rotation.x = Math.PI / 2;
  m.position.set(x, y, z);
  m.castShadow = true;
  g.add(m);
  return m;
}

/** A flat disc facing along Z (`back`: facing +Z, towards the eye). */
function disc(g: Object3D, mat: Material, r: number, x: number, y: number, z: number, back = true, sides = 24): Mesh {
  const m = new Mesh(new CircleGeometry(r, sides), mat);
  m.position.set(x, y, z);
  if (!back) m.rotation.y = Math.PI;
  g.add(m);
  return m;
}

const LIMB_UP = new Vector3(0, 1, 0);
const limbDir = new Vector3();

/** A round, tapering limb from `a` (radius `ra`) to `b` (radius `rb`). */
function limb(g: Object3D, mat: Material, a: Vector3, b: Vector3, ra: number, rb: number, sides = 10): Mesh {
  limbDir.subVectors(b, a);
  const len = limbDir.length();
  const m = new Mesh(new CylinderGeometry(ra, rb, len, sides), mat);
  m.position.addVectors(a, b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(LIMB_UP, limbDir.divideScalar(len));
  g.add(m);
  return m;
}

/** A sleeved forearm from the cuff `a` back to `b`, with folds in the cloth. */
function sleeveArm(g: Object3D, a: Vector3, b: Vector3, ra: number, rb: number): void {
  limb(g, sleeve, a, b, ra, rb, 18);
  for (const [t, w] of [[0.16, 0.022], [0.3, 0.016], [0.47, 0.026]] as const) {
    const p0 = a.clone().lerp(b, t);
    const p1 = a.clone().lerp(b, t + w / a.distanceTo(b));
    const r = (ra + (rb - ra) * t) * 1.045;
    limb(g, sleeveDark, p0, p1, r, r * 0.985, 18);
  }
}

/**
 * The right hand round the pistol grip, in the grip's frame (its axis up Y,
 * the front of the grip towards −Z): back of the hand on the right, three
 * fingers wrapped round the front, the thumb over the left, the trigger
 * finger laid along the guard, a hard knuckle pad and the glove's cuff.
 */
/** A rounded finger or thumb segment from `a` to `b`. */
function finger(g: Object3D, mat: Material, a: Vector3, b: Vector3, r: number): Mesh {
  const len = a.distanceTo(b);
  const m = new Mesh(new CapsuleGeometry(r, Math.max(0.001, len - 2 * r), 3, 8), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), b.clone().sub(a).normalize());
  m.castShadow = true;
  g.add(m);
  return m;
}
const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

function rightHand(g: Group): void {
  const h = new Group();
  h.position.set(0.002, -0.078, 0.08);
  h.rotation.x = -0.35;
  g.add(h);
  box(h, glove, 0.022, 0.085, 0.062, 0.026, 0.0, 0.004); // back of the hand
  // Hard-knuckle shell: a moulded plate over the knuckles with vent slots.
  box(h, gloveArmour, 0.009, 0.072, 0.03, 0.04, -0.012, -0.016);
  for (let i = 0; i < 3; i++) box(h, gloveDark, 0.003, 0.004, 0.02, 0.045, 0.012 - i * 0.02, -0.016);
  box(h, gloveArmour, 0.007, 0.05, 0.03, 0.039, 0.0, 0.016); // back-of-hand pad
  box(h, glovePalm, 0.05, 0.06, 0.022, 0.008, 0.008, 0.034); // heel of the hand, behind the grip
  for (let i = 0; i < 3; i++) {
    const y = -0.006 - i * 0.019;
    // Each finger in two joints: across the front of the grip, then curled back down the left side.
    finger(h, glove, v(0.026, y, -0.026), v(-0.012, y, -0.034), 0.0085);
    finger(h, glovePalm, v(-0.012, y, -0.034), v(-0.022, y - 0.002, -0.008), 0.0078);
    box(h, gloveArmour, 0.012, 0.012, 0.006, 0.01, y, -0.034); // finger pad
  }
  finger(h, glove, v(0.01, 0.03, 0.022), v(-0.018, 0.04, 0.002), 0.0095); // thumb over the top, left side
  finger(h, gloveDark, v(-0.018, 0.04, 0.002), v(-0.022, 0.05, -0.022), 0.0085);
  box(h, gloveDark, 0.054, 0.024, 0.054, 0.012, 0.062, 0.03); // cuff strap
  box(h, gloveArmour, 0.012, 0.018, 0.02, 0.04, 0.062, 0.03); // hook-and-loop tab
  // Trigger finger along the side of the guard, tip by the trigger.
  box(g, glove, 0.013, 0.013, 0.045, 0.012, -0.036, 0.04);
  box(g, glove, 0.012, 0.012, 0.018, 0.004, -0.04, 0.014);
  // Forearm back to the camera, with a fold at the cuff.
  sleeveArm(g, new Vector3(0.026, -0.11, 0.13), new Vector3(0.12, -0.3, 0.52), 0.032, 0.042);
  limb(g, sleeveDark, new Vector3(0.024, -0.107, 0.122), new Vector3(0.032, -0.122, 0.15), 0.039, 0.04);
}

/**
 * The left hand, its own group with its origin at the palm (moved to change
 * magazines): back of the hand on the left, fingers curled round the grip
 * (or under the handguard), thumb up over the top, a watch on the wrist.
 */
function leftHandGroup(arm = true): Group {
  // Origin at the middle of the foregrip, its axis up Y, the muzzle towards −Z.
  const h = new Group();
  // Back of the hand on the left of the grip, the palm round its back edge.
  box(h, glove, 0.016, 0.07, 0.05, -0.026, 0.0, 0.012);
  // Hard-knuckle shell over the knuckle row, vent slots, and a pad on the back of the hand.
  box(h, gloveArmour, 0.009, 0.074, 0.026, -0.04, 0.0, 0.004);
  for (let i = 0; i < 3; i++) box(h, gloveDark, 0.003, 0.004, 0.018, -0.045, 0.02 - i * 0.02, 0.004);
  box(h, gloveArmour, 0.007, 0.05, 0.026, -0.036, 0.0, 0.03);
  box(h, glovePalm, 0.03, 0.07, 0.02, -0.01, -0.002, 0.024); // heel of the palm behind the grip
  // Four fingers wrapped round the front of the grip, tips curling back on its right side.
  for (let i = 0; i < 4; i++) {
    const y = 0.026 - i * 0.0175;
    const r = i === 3 ? 0.0072 : 0.0082;
    finger(h, glove, v(-0.03, y, 0.008), v(-0.026, y, -0.014), r * 1.12); // knuckle
    finger(h, glove, v(-0.026, y, -0.014), v(-0.004, y, -0.026), r);
    finger(h, glove, v(-0.004, y, -0.026), v(0.016, y, -0.018), r * 0.95);
    finger(h, glovePalm, v(0.016, y, -0.018), v(0.022, y - 0.002, -0.002), r * 0.88);
    box(h, gloveArmour, 0.012, r * 1.5, 0.006, -0.015, y, -0.024, 0, 0.5); // finger pad
  }
  // Thumb across the back of the grip.
  finger(h, glove, v(-0.022, 0.03, 0.02), v(0.002, 0.034, 0.026), 0.0092);
  finger(h, gloveDark, v(0.002, 0.034, 0.026), v(0.02, 0.03, 0.016), 0.0084);
  // Wrist and cuff, then the forearm down and back to the elbow.
  box(h, gloveArmour, 0.014, 0.016, 0.02, -0.05, -0.05, 0.04, 0.6); // cuff tab
  limb(h, gloveDark, new Vector3(-0.03, -0.034, 0.024), new Vector3(-0.046, -0.058, 0.052), 0.026, 0.03);
  box(h, watch, 0.024, 0.026, 0.02, -0.056, -0.06, 0.066, 0.4, 0, -0.5); // watch face on the wrist
  if (!arm) return h;
  sleeveArm(h, new Vector3(-0.044, -0.062, 0.056), new Vector3(-0.3, -0.19, 0.4), 0.031, 0.041);
  limb(h, sleeveDark, new Vector3(-0.042, -0.06, 0.052), new Vector3(-0.052, -0.074, 0.074), 0.034, 0.035);
  return h;
}

/** A gloved left fist round a handle up Y, without its forearm (the katana's hands). */
export const fistGroup = (): Group => leftHandGroup(false);
export const sleeveMaterial = sleeve;

function point(g: Object3D, x: number, y: number, z: number): Object3D {
  const o = new Object3D();
  o.position.set(x, y, z);
  g.add(o);
  return o;
}

/** A length of Picatinny rail along Z: the rail itself and its cross-slots. */
function rail(g: Object3D, mat: Material, y: number, z0: number, z1: number): void {
  const len = z1 - z0;
  box(g, mat, 0.022, 0.011, len, 0, y, (z0 + z1) / 2);
  for (let z = z0 + 0.006; z < z1 - 0.004; z += 0.0105) box(g, slot, 0.0225, 0.004, 0.0035, 0, y + 0.0045, z);
}

/** A rail clamp with its cross-bolt knob, for an optic's base. */
function clamp(g: Object3D, mat: Material, z: number, len: number): void {
  box(g, mat, 0.03, 0.014, len, 0, 0.079, z);
  box(g, mat, 0.008, 0.02, len * 0.7, -0.017, 0.072, z);
  tube(g, mat, 0.006, 0.01, 0.019, 0.074, z, 10).rotation.set(0, 0, Math.PI / 2);
}

/**
 * Holographic sight, rebuilt: a squared-off hood with protective wings over a
 * big, nearly clear window, the battery box and buttons at the back, and the
 * reticle (a 65-MOA ring with a dot and four ticks) glowing in the glass.
 */
function holoSight(g: Group, y: number): void {
  clamp(g, optic, -0.03, 0.07);
  const top = y + 0.027;
  // Base: long and low, its nose sloping down at the front where the battery lies across it.
  profile(g, optic, [[0.014, 0.072], [0.014, 0.094], [-0.066, 0.096], [-0.094, 0.09], ['q', -0.104, 0.086, -0.104, 0.078], [-0.1, 0.072]], 0.042, 0, 0.003);
  const bt = tube(g, optic, 0.0088, 0.05, 0, 0.083, -0.088, 18);
  bt.rotation.set(0, 0, Math.PI / 2);
  for (const sx of [-1, 1]) {
    const cap = tube(g, opticGrey, 0.0094, 0.006, sx * 0.027, 0.083, -0.088, 18);
    cap.rotation.set(0, 0, Math.PI / 2);
    for (let i = 0; i < 8; i++) box(g, slot, 0.0062, 0.0012, 0.0016, sx * 0.027, 0.083 + Math.sin(i * 0.785) * 0.0095, -0.088 + Math.cos(i * 0.785) * 0.0095, i * 0.785); // knurling
  }
  // Quick-detach lever on the left of the base, and the two buttons at the back left.
  profile(g, optic, [[-0.03, 0.074], [0.004, 0.076], [0.006, 0.084], [-0.028, 0.084]], 0.004, -0.024, 0.0012);
  for (const z of [0.0, 0.01]) box(g, opticGrey, 0.004, 0.006, 0.007, -0.0225, 0.1, z);
  // The hood: two thick side plates with the front edge raked back, a flat roof plate and a
  // rear cross-bar, standing up off the base round the big window. Wider than the base.
  for (const sx of [-1, 1]) {
    profile(g, optic, [[0.008, 0.094], [0.008, top - 0.004], ['q', 0.008, top, 0.003, top], [-0.05, top], ['q', -0.058, top, -0.062, top - 0.006], [-0.078, 0.104], [-0.078, 0.094]], 0.0065, sx * 0.0285, 0.002);
    for (let i = 0; i < 4; i++) box(g, slot, 0.0012, 0.0035, 0.02, sx * 0.0322, 0.107 + i * 0.008, -0.025); // grip ribs on the side plates
  }
  profile(g, optic, [[0.008, top - 0.006], [0.008, top], [-0.05, top], ['q', -0.058, top, -0.062, top - 0.006], [-0.056, top - 0.006]], 0.051, 0, 0.0015); // roof
  box(g, optic, 0.051, 0.006, 0.008, 0, 0.097, -0.074); // front sill
  box(g, optic, 0.051, 0.005, 0.006, 0, 0.0965, 0.005); // rear sill
  // Two panes, the front one tilted back with the rake of the hood.
  box(g, glass, 0.05, top - 0.1, 0.0015, 0, (top + 0.1) / 2, -0.066, -0.12);
  box(g, glass, 0.05, top - 0.1, 0.0015, 0, (top + 0.1) / 2, 0.0);
  // Reticle on the front pane: ring, centre dot, ticks, and a soft glow behind each.
  const ring = new Mesh(new TorusGeometry(0.0095, 0.00038, 6, 96), reticle);
  ring.position.set(0, y, -0.0685);
  g.add(ring);
  const halo = new Mesh(new RingGeometry(0.0091, 0.0099, 96), reticleGlow);
  halo.position.set(0, y, -0.0688);
  g.add(halo);
  // A pin-sharp centre dot, about a fifth the size it was, with only a faint bloom: precise at range.
  disc(g, reticle, 0.0004, 0, y, -0.0684, true, 20);
  disc(g, reticleGlow, 0.00075, 0, y, -0.0687, true, 20);
  for (const [x, yy] of [[0, 1], [0, -1], [1, 0], [-1, 0]] as const) {
    box(g, reticle, x ? 0.0024 : 0.00042, yy ? 0.0024 : 0.00042, 0.0004, x * 0.0117, y + yy * 0.0117, -0.0685);
  }
}

/** Micro red dot on a riser: a short tube, the dot floating in its front lens. */
function redDot(g: Group, y: number): void {
  clamp(g, optic, -0.03, 0.05);
  box(g, optic, 0.03, y - 0.098, 0.045, 0, (y + 0.084) / 2 - 0.007, -0.03); // riser
  tube(g, opticInner, 0.0165, 0.055, 0, y, -0.03, 18, 0.0165, true);
  tube(g, opticInner, 0.0185, 0.008, 0, y, -0.058, 18, 0.0185, true); // front bell
  tube(g, opticGrey, 0.009, 0.012, 0.019, y, -0.03, 12).rotation.set(0, 0, Math.PI / 2); // brightness dial
  tube(g, opticGrey, 0.008, 0.012, 0, y + 0.019, -0.03, 12).rotation.set(0, 0, 0); // turret
  disc(g, glass, 0.0145, 0, y, -0.0575);
  disc(g, glass, 0.0145, 0, y, -0.0025);
  disc(g, reticle, 0.00045, 0, y, -0.057, true, 20);
  disc(g, reticleGlow, 0.0008, 0, y, -0.0572, true, 20);
}

/** A tube scope (3× prism or 8× long): proper rings or a one-piece mount, bells, knurled turrets. */
function scope(g: Group, y: number, long: boolean): void {
  const len = long ? 0.3 : 0.15;
  const r = long ? 0.0155 : 0.016;
  const front = long ? -0.24 : -0.12;
  const zc = front + len / 2;
  if (long) {
    // Two rings, each a clamp on the rail, a waisted upright and a split cap over the tube.
    for (const z of [-0.13, 0.0]) {
      clamp(g, optic, z, 0.024);
      profile(g, optic, [[z - 0.011, 0.084], [z + 0.011, 0.084], [z + 0.008, y - r * 0.6], [z - 0.008, y - r * 0.6]], 0.022, 0, 0.003);
      tube(g, optic, r + 0.0045, 0.018, 0, y, z, 28);
      box(g, opticGrey, 0.03 + r * 2, 0.002, 0.016, 0, y, z); // the split line
      for (const sx of [-1, 1]) tube(g, opticGrey, 0.0025, 0.006, sx * (r + 0.004), y + 0.006, z, 8).rotation.set(0, 0, Math.PI / 2); // cap screws
    }
  } else {
    clamp(g, optic, -0.05, 0.09);
    profile(g, optic, [[-0.095, 0.084], [-0.005, 0.084], [-0.012, y - r * 0.5], [-0.088, y - r * 0.5]], 0.034, 0, 0.004);
  }
  tube(g, optic, r, len, 0, y, zc, 28);
  // Objective bell, front: a smooth flare out to a sunshade, then the lens deep inside it.
  const ob = long ? 0.027 : 0.022;
  tube(g, optic, ob, 0.06, 0, y, front - 0.03, 28, r);
  tube(g, optic, ob, long ? 0.05 : 0.02, 0, y, front - (long ? 0.085 : 0.07), 28);
  tube(g, opticInner, ob - 0.0025, 0.004, 0, y, front - (long ? 0.11 : 0.08), 28, ob - 0.0025, true);
  disc(g, scopeLens, ob - 0.003, 0, y, front - 0.062, false, 28);
  // Eyepiece, back: the power ring with its throw lever, then the fast-focus ocular.
  const back = front + len;
  tube(g, optic, r, 0.03, 0, y, back + 0.015, 28, 0.02);
  tube(g, opticGrey, r + 0.0015, 0.016, 0, y, back - 0.012, 28);
  box(g, opticGrey, 0.004, 0.012, 0.006, r + 0.004, y + 0.004, back - 0.012, 0, 0, -0.6);
  tube(g, rubber, 0.021, 0.022, 0, y, back + 0.04, 28);
  disc(g, scopeLens, 0.017, 0, y, back + 0.0512, true, 28);
  // Turrets: elevation on top, windage right, parallax left, each knurled with a zero line.
  const turret = (dx: number, dy: number, rot: number, rr: number) => {
    const base = tube(g, optic, rr + 0.003, 0.008, dx * (r + 0.004), y + dy * (r + 0.004), zc, 20);
    base.rotation.set(0, 0, rot);
    const cap = tube(g, opticGrey, rr, 0.016, dx * (r + 0.014), y + dy * (r + 0.014), zc, 24);
    cap.rotation.set(0, 0, rot);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const m = box(g, optic, 0.0015, 0.0015, 0.014, 0, 0, 0);
      const ox = Math.cos(a) * rr, oz = Math.sin(a) * rr;
      if (dy) m.position.set(ox, y + dy * (r + 0.014), zc + oz);
      else m.position.set(dx * (r + 0.014), y + ox, zc + oz);
      m.rotation.set(dy ? Math.PI / 2 : 0, 0, dy ? 0 : Math.PI / 2);
    }
  };
  turret(0, 1, 0, long ? 0.011 : 0.009);
  turret(1, 0, Math.PI / 2, long ? 0.0105 : 0.009);
  if (long) turret(-1, 0, Math.PI / 2, 0.009);
  else {
    // The prism scope's backup red dot on top, and its glowing fibre strip.
    box(g, optic, 0.022, 0.018, 0.03, 0, y + r + 0.008, zc - 0.03);
    box(g, reticleGlow, 0.004, 0.003, 0.05, 0, y + r + 0.002, zc + 0.04);
  }
}

/** Flip-up iron sights, raised: an aperture at the back and a post between wings at the front (at `front`). */
function irons(g: Group, y: number, front: number): void {
  box(g, optic, 0.022, 0.012, 0.03, 0, 0.078, 0.085);
  for (const s of [-1, 1]) box(g, optic, 0.004, y - 0.078, 0.01, s * 0.0105, (y + 0.078) / 2, 0.085);
  const ring = new Mesh(new TorusGeometry(0.0068, 0.0016, 8, 24), optic);
  ring.position.set(0, y, 0.085);
  g.add(ring);
  box(g, optic, 0.02, 0.012, 0.03, 0, 0.074, front);
  for (const s of [-1, 1]) box(g, optic, 0.003, y - 0.07, 0.012, s * 0.008, (y + 0.07) / 2 + 0.002, front);
  box(g, optic, 0.0025, y - 0.074, 0.003, 0, (y + 0.074) / 2, front); // front post
  disc(g, whiteDot, 0.0009, 0, y - 0.001, front + 0.002, true, 8);
}

/** A drum magazine of radius `r` under a short feed neck. */
function drumMag(mag: Group, p: Paint, r: number): void {
  const w = r;
  box(mag, p.furniture, 0.026, 0.07, 0.066, 0, -0.045, 0);
  const cy = -0.07 - r;
  const drum = tube(mag, p.furniture, r, w, 0, cy, 0.0, 28);
  drum.rotation.set(0, 0, Math.PI / 2);
  for (const s of [-1, 1]) {
    const cap = tube(mag, p.furnitureDark, r * 0.78, 0.004, s * (w / 2 + 0.001), cy, 0, 24);
    cap.rotation.set(0, 0, Math.PI / 2);
    const hub = tube(mag, p.metal, 0.012, 0.006, s * (w / 2 + 0.004), cy, 0, 12);
    hub.rotation.set(0, 0, Math.PI / 2);
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    box(mag, p.furnitureDark, w + 0.004, 0.006, 0.02, 0, cy + Math.sin(a) * (r - 0.001), Math.cos(a) * (r - 0.001), a);
  }
}

/** The SMG's long, straight stick magazine: raked back as it goes down, notched up its front edge, with a stepped base. */
function rakedMag(mag: Group, p: Paint, len: number): void {
  const k = 0.32; // back per metre down
  const at = (y: number, d: number): [number, number] => [d - y * k, y];
  profile(mag, p.furniture, [at(0.05, -0.021), at(0.05, 0.021), at(-len, 0.021), at(-len - 0.007, -0.021)], 0.029, 0, 0.004);
  // Pressed panel down each side, and the base plate with its catch slot.
  for (const sx of [-1, 1]) {
    profile(mag, p.furnitureDark, [at(-0.004, -0.0125), at(-0.004, 0.0145), at(-len + 0.026, 0.0145), at(-len + 0.022, -0.0125)], 0.0016, sx * 0.0147, 0.0005);
    profile(mag, slot, [at(-len + 0.013, -0.007), at(-len + 0.015, 0.008), at(-len + 0.011, 0.008), at(-len + 0.009, -0.007)], 0.0012, sx * 0.0163, 0);
  }
  profile(mag, p.furnitureDark, [at(-len + 0.018, -0.0225), at(-len + 0.022, 0.0225), at(-len - 0.002, 0.0225), at(-len - 0.01, -0.0225)], 0.0315, 0, 0.003);
  for (let y = -0.006; y > -len + 0.03; y -= 0.0062) box(mag, p.furnitureDark, 0.022, 0.0032, 0.003, 0, y, -0.0214 - y * k, 0.31);
}

/** A straight box magazine, `w` wide and `d` front to back, `len` long, raked forward by `rake` (rad). */
function boxMag(mag: Group, p: Paint, w: number, d: number, len: number, rake: number): void {
  box(mag, p.furniture, w, len, d, 0, -len / 2 + 0.03, -Math.sin(rake) * len * 0.5, rake);
  box(mag, p.metal, w + 0.004, 0.012, d + 0.008, 0, -len + 0.03, -Math.sin(rake) * len, rake); // base plate
  for (let i = 0; i < Math.floor(len / 0.03); i++) {
    for (const s of [-1, 1]) box(mag, p.furnitureDark, 0.003, 0.006, d * 0.7, s * (w / 2 + 0.0005), -0.02 - i * 0.026, -Math.sin(rake) * (0.05 + i * 0.026), rake);
  }
}

/** A curved magazine `w` wide and `d` front to back, `len` long, its bottom swept forward by `sweep`, ribbed along each side. */
function curvedMag(mag: Group, p: Paint, w: number, d: number, len: number, sweep: number): void {
  const fz = -d / 2, bz = d / 2;
  profile(mag, p.furniture, [
    [fz, 0.03], [bz, 0.03], [bz, -0.03], ['q', bz, -len * 0.7, bz - sweep, -len + 0.004],
    [fz - sweep, -len], ['q', fz, -len * 0.65, fz, -0.03],
  ], w, 0, Math.min(0.0035, w * 0.15));
  profile(mag, p.furnitureDark, [[fz - sweep - 0.005, -len + 0.006], [bz - sweep + 0.006, -len + 0.01], [bz - sweep + 0.007, -len - 0.007], [fz - sweep - 0.004, -len - 0.011]], w + 0.005, 0, 0.003);
  const n = Math.max(3, Math.round(len / 0.035));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / (n + 0.6);
    const y = -0.04 - t * (len - 0.06);
    const lean = t * t * sweep;
    for (const sx of [-1, 1]) profile(mag, p.furnitureDark, [[fz + 0.006 - lean, y + 0.003], [bz - 0.006 - lean, y + 0.003], [bz - 0.006 - lean, y - 0.003], [fz + 0.006 - lean, y - 0.003]], 0.002, sx * (w / 2 + 0.0002), 0.0006);
  }
}

/** The magazine (a separate group so it can be dropped and swapped): its shape depends on the gun. */
function magazine(l: Loadout, p: Paint): Group {
  const mag = new Group();
  const slotN = MAGS[l.mag].slot;
  const grow = 1 + 0.33 * slotN;
  switch (l.gun) {
    case 'smg':
      if (l.mag === 'drum') {
        drumMag(mag, p, 0.055);
        for (const c of mag.children) c.position.y += 0.05;
      } else rakedMag(mag, p, slotN ? 0.18 : 0.139);
      break;
    case 'shotgun':
      if (l.mag === 'drum') drumMag(mag, p, 0.08);
      else curvedMag(mag, p, 0.036, 0.08, 0.15 * (slotN ? 1.35 : 1), 0.075);
      break;
    case 'battle':
      if (l.mag === 'drum') drumMag(mag, p, 0.075);
      else boxMag(mag, p, 0.03, 0.075, 0.14 * (slotN ? 1.2 : 1), 0.12);
      break;
    case 'launcher':
      // The battery and coolant unit clipped under the tube: swapped with each reload.
      box(mag, p.metal, 0.05, 0.05, 0.1, 0, -0.02, 0);
      box(mag, p.furnitureDark, 0.052, 0.012, 0.09, 0, 0.0, 0);
      tube(mag, p.metal, 0.012, 0.03, 0, -0.02, -0.065, 10);
      box(mag, gold, 0.03, 0.006, 0.002, 0, -0.02, 0.0505); // contacts
      break;
    case 'sniper':
      boxMag(mag, p, 0.032, 0.085, 0.06 * grow * (slotN === 2 ? 1.3 : 1), 0.05);
      break;
    case 'lmg': {
      // A box of linked rounds under the gun, its belt running up into the feed.
      const h = 0.09 + 0.03 * slotN;
      box(mag, p.furniture, 0.075, h, 0.12, 0, -0.03 - h / 2, 0.0);
      box(mag, p.furnitureDark, 0.077, 0.012, 0.122, 0, -0.03 - h * 0.25, 0.0);
      box(mag, p.metal, 0.06, 0.008, 0.1, 0, -0.03 - h - 0.004, 0.0);
      box(mag, p.furnitureDark, 0.004, h * 0.6, 0.05, 0.039, -0.03 - h / 2, 0.0); // pouch strap
      box(mag, brass, 0.024, 0.03, 0.03, 0, -0.005, 0.0); // belt into the feed
      break;
    }
    default:
      if (l.mag === 'drum') drumMag(mag, p, 0.07);
      else {
        // A curved polymer magazine: straight where it seats, sweeping forward below the
        // magwell, ribbed along its sides, with a flared base plate.
        const k = l.mag === 'extended' ? 1.33 : 1;
        const L = 0.2 * k;
        const fz = -0.033 - 0.042 * k;
        const bz = 0.033 - 0.046 * k;
        profile(mag, p.furniture, [
          [-0.033, 0.03], [0.033, 0.03], [0.033, -0.04], ['q', 0.034, -L * 0.62, bz, -L + 0.004],
          [fz, -L], ['q', -0.034, -L * 0.6, -0.033, -0.04],
        ], 0.026, 0, 0.0035);
        // Base plate, tilted to follow the curve.
        profile(mag, p.furnitureDark, [[fz - 0.005, -L + 0.006], [bz + 0.006, -L + 0.01], [bz + 0.007, -L - 0.006], [fz - 0.004, -L - 0.01]], 0.031, 0, 0.003);
        // Ribs along each side, following the sweep.
        for (let i = 0; i < Math.round(5 * k); i++) {
          const t = (i + 0.5) / (5.6 * k);
          const y = -0.05 - t * (L - 0.07);
          const lean = t * t * 0.045 * k;
          for (const sx of [-1, 1]) profile(mag, p.furnitureDark, [[-0.022 - lean, y + 0.003], [0.022 - lean * 1.05, y + 0.003], [0.022 - lean * 1.05, y - 0.003], [-0.022 - lean, y - 0.003]], 0.002, sx * 0.0132, 0.0006);
        }
        // Witness window on the right.
        profile(mag, slot, [[0.012, -0.03], [0.02, -0.03], [0.019, -0.09], [0.011, -0.09]], 0.0015, 0.0133, 0);
      }
  }
  return mag;
}

/** The muzzle device at the end of the barrel (`e`, model z). */
function muzzleDevice(g: Group, l: Loadout, p: Paint, e: number): void {
  const o = e + 0.65;
  if (l.muzzle === 'brake' && (l.gun === 'sniper' || l.gun === 'battle')) {
    // A big three-port brake for the full-power rifles: a flat-sided block with deep side ports.
    const big = l.gun === 'sniper' ? 1 : 0.85;
    const z0 = e + 0.012;
    section(g, p.metal, rounded(0.036 * big, 0.03 * big, 0.008, 0, 0.03), z0 - 0.085 * big, z0, 0.003);
    for (let i = 0; i < 3; i++) for (const sx of [-1, 1]) box(g, slot, 0.006, 0.019 * big, 0.014 * big, sx * 0.0165 * big, 0.03, z0 - 0.018 * big - i * 0.024 * big);
    disc(g, slot, 0.008, 0, 0.03, z0 - 0.0855 * big, false, 14);
    return;
  }
  if (l.muzzle === 'suppressor' && l.gun === 'smg') {
    // A squared-off can with chamfered corners and slanted flutes cut across its flats.
    const z1 = e - 0.18, z0 = e + 0.012;
    const flats = (w: number, c: number): ProfilePt[] => { const h = w / 2; return [[-h + c, 0.03 - h], [h - c, 0.03 - h], [h, 0.03 - h + c], [h, 0.03 + h - c], [h - c, 0.03 + h], [-h + c, 0.03 + h], [-h, 0.03 + h - c], [-h, 0.03 - h + c]]; };
    tube(g, p.metal, 0.0125, 0.03, 0, 0.03, z0 + 0.008, 20); // mount collar
    section(g, can, flats(0.039, 0.009), z1, z0, 0.003);
    section(g, p.metal, flats(0.0365, 0.0085), z1 - 0.003, z1 + 0.004, 0.0015);
    for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) {
      const z = z0 - 0.045 - i * 0.009;
      profile(g, slot, [[z, 0.041], [z + 0.0025, 0.041], [z + 0.0105, 0.019], [z + 0.008, 0.019]], 0.0012, sx * 0.0194, 0);
    }
    disc(g, slot, 0.0065, 0, 0.03, z1 - 0.0035, false, 16);
    return;
  }
  if (l.muzzle === 'suppressor') {
    tube(g, can, 0.019, 0.2, 0, 0.03, -0.73 + o, 20);
    tube(g, p.metal, 0.0205, 0.014, 0, 0.03, -0.637 + o, 20); // mount
    tube(g, p.metal, 0.0205, 0.01, 0, 0.03, -0.825 + o, 20); // end cap
    for (let i = 0; i < 5; i++) tube(g, slot, 0.0193, 0.002, 0, 0.03, -0.67 - i * 0.03 + o, 20);
    disc(g, slot, 0.006, 0, 0.03, -0.8305 + o, false, 12);
  } else if (l.muzzle === 'flash') {
    tube(g, p.metal, 0.011, 0.055, 0, 0.03, -0.675 + o, 12);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      box(g, slot, 0.003, 0.003, 0.03, Math.cos(a) * 0.0105, 0.03 + Math.sin(a) * 0.0105, -0.685 + o, 0, 0, a);
    }
  } else {
    tube(g, bronze, 0.0145, 0.065, 0, 0.03, -0.675 + o, 14);
    for (let i = 0; i < 3; i++) {
      for (const s of [-1, 1]) box(g, slot, 0.004, 0.008, 0.009, s * 0.0135, 0.03, -0.655 - i * 0.017 + o);
      box(g, slot, 0.012, 0.003, 0.009, 0, 0.0445, -0.655 - i * 0.017 + o);
    }
  }
}

/** Trigger guard, gold trigger, safety, controls and the pistol grip: the same on every gun (`open`: the SMG's body is its own guard). */
function fireControls(g: Group, p: Paint, open = false): void {
  const black = p.metal;
  // Trigger guard: one bent loop, flared at the front where it meets the magwell.
  if (!open)
    profile(g, black, [[-0.016, -0.03], [0.066, -0.03], [0.066, -0.05], ['q', 0.065, -0.063, 0.05, -0.063], [-0.002, -0.061], ['q', -0.016, -0.059, -0.016, -0.044]], 0.01, 0, 0.0018,
      [[[-0.008, -0.037], [0.058, -0.037], [0.058, -0.049], ['q', 0.057, -0.056, 0.047, -0.056], [0.0, -0.055], ['q', -0.008, -0.054, -0.008, -0.045]]]);
  // A curved, flat-faced trigger blade.
  profile(g, gold, [[0.014, -0.032], [0.022, -0.032], ['q', 0.03, -0.044, 0.026, -0.053], [0.021, -0.053], ['q', 0.023, -0.044, 0.014, -0.034]], 0.006, 0, 0.0012);
  box(g, gold, 0.003, 0.01, 0.016, -0.0245, 0.005, 0.045); // safety selector
  tube(g, black, 0.006, 0.006, -0.0245, 0.005, 0.045, 12).rotation.set(0, 0, Math.PI / 2); // its pivot
  if (!open) box(g, black, 0.004, 0.012, 0.012, 0.025, -0.02, -0.03); // magazine release
  // The pistol grip: raked back, a swell for the palm, a finger groove at the front, a
  // flared base, and a beavertail over the web of the hand. Soft-edged all round.
  const grip: ProfilePt[] = [
    [0.05, -0.03], ['q', 0.048, -0.058, 0.057, -0.07], ['q', 0.066, -0.082, 0.062, -0.098], ['q', 0.06, -0.12, 0.072, -0.137],
    ['q', 0.076, -0.144, 0.088, -0.145], [0.108, -0.145], ['q', 0.12, -0.144, 0.119, -0.132], ['q', 0.117, -0.09, 0.103, -0.052],
    ['q', 0.105, -0.038, 0.12, -0.033], ['q', 0.124, -0.03, 0.121, -0.024], [0.07, -0.024],
  ];
  profile(g, p.furniture, grip, 0.033, 0, 0.0095);
  // Stippled panels moulded into each side.
  const panel: ProfilePt[] = [[0.064, -0.05], ['q', 0.06, -0.09, 0.072, -0.128], [0.106, -0.13], ['q', 0.11, -0.09, 0.098, -0.056]];
  for (const sx of [-1, 1]) profile(g, p.furnitureDark, panel, 0.002, sx * 0.0162, 0.0005);
  profile(g, p.furnitureDark, [[0.072, -0.137], [0.115, -0.139], [0.116, -0.145], [0.072, -0.145]], 0.034, 0, 0.002); // base cap
}

/** Ejection port on the right of the receiver, with brass of the bolt showing. */
function ejectionPort(g: Group, p: Paint, x: number): void {
  box(g, slot, 0.004, 0.018, 0.058, x, 0.036, 0.0);
  box(g, brass, 0.003, 0.011, 0.04, x + 0.0007, 0.036, 0.0);
  box(g, p.metal, 0.002, 0.02, 0.062, x + 0.0015, 0.022, 0.0, 0.35); // dust cover, open
}

/** Buffer tube and the adjustable carbine stock: a contoured shell with a raised cheek weld, sling slot and a thick rubber pad. */
function carbineStock(g: Group, p: Paint): void {
  tube(g, p.metal, 0.016, 0.19, 0, 0.034, 0.195, 20);
  tube(g, p.metal, 0.02, 0.012, 0, 0.034, 0.108, 8); // castle nut
  for (let i = 0; i < 4; i++) box(g, p.metal, 0.044, 0.004, 0.003, 0, 0.034, 0.104 + i * 0.003, 0, 0, (i * Math.PI) / 4); // its notches
  profile(g, p.metal, [[0.11, 0.05], [0.12, 0.05], [0.122, 0.012], [0.11, 0.012]], 0.034, 0, 0.002); // end plate, sling loop
  const shell: ProfilePt[] = [
    [0.18, 0.058], ['q', 0.24, 0.066, 0.31, 0.068], [0.322, 0.066], [0.322, -0.042], ['q', 0.32, -0.05, 0.308, -0.05],
    ['q', 0.27, -0.032, 0.236, -0.006], ['q', 0.21, 0.008, 0.18, 0.01],
  ];
  profile(g, p.furniture, shell, 0.04, 0, 0.007, [[[0.276, -0.022], ['q', 0.292, -0.032, 0.305, -0.035], [0.307, -0.024], ['q', 0.292, -0.018, 0.28, -0.014]]]);
  // Storage tubes moulded along each side.
  for (const sx of [-1, 1]) {
    const st = tube(g, p.furniture, 0.012, 0.11, sx * 0.019, 0.035, 0.26, 18);
    st.scale.set(0.8, 1, 1);
    disc(g, p.furnitureDark, 0.0095, sx * 0.019, 0.035, 0.3155, true, 16);
  }
  // Side storage panels and the cheek weld.
  for (const sx of [-1, 1]) profile(g, p.furnitureDark, [[0.2, 0.052], [0.3, 0.06], [0.302, 0.012], [0.24, 0.012], ['q', 0.21, 0.02, 0.2, 0.03]], 0.002, sx * 0.0232, 0.0005);
  profile(g, p.furnitureDark, [[0.2, 0.06], ['q', 0.25, 0.076, 0.31, 0.078], [0.31, 0.066], [0.2, 0.054]], 0.03, 0, 0.004);
  // Recoil pad, with its grooves.
  profile(g, rubber, [[0.32, 0.07], [0.338, 0.07], [0.338, -0.048], ['q', 0.336, -0.054, 0.326, -0.054], [0.32, -0.048]], 0.05, 0, 0.005);
  for (let i = 0; i < 5; i++) box(g, slot, 0.051, 0.002, 0.004, 0, -0.036 + i * 0.022, 0.333);
  box(g, p.metal, 0.01, 0.012, 0.03, 0, -0.004, 0.2); // adjustment lever
  tube(g, p.metal, 0.006, 0.012, -0.026, 0.022, 0.28, 8); // sling swivel
}

/** A fixed stock: a one-piece moulded butt sweeping down from the receiver, with a sling slot, cheek rest and pad (battle rifle, machine gun). */
function fixedStock(g: Group, p: Paint, len: number): void {
  profile(g, p.metal, [[0.098, 0.058], [0.135, 0.058], [0.135, 0.004], [0.098, 0.004]], 0.044, 0, 0.003); // receiver end cap
  const z1 = 0.16 + len;
  profile(g, p.furniture, [
    [0.13, 0.058], ['q', 0.2, 0.06, z1, 0.064], [z1, -0.066], ['q', z1 - 0.004, -0.074, z1 - 0.02, -0.074],
    ['q', 0.16 + len * 0.45, -0.05, 0.15, -0.008], [0.13, 0.002],
  ], 0.044, 0, 0.007, [[[z1 - 0.07, -0.03], ['q', z1 - 0.04, -0.044, z1 - 0.024, -0.05], [z1 - 0.022, -0.034], ['q', z1 - 0.045, -0.024, z1 - 0.066, -0.016]]]);
  profile(g, p.furnitureDark, [[0.17, 0.062], ['q', 0.2, 0.074, z1 - 0.02, 0.076], [z1 - 0.02, 0.06], [0.17, 0.054]], 0.034, 0, 0.005); // cheek rest
  for (const sx of [-1, 1]) profile(g, p.furnitureDark, [[0.17, 0.045], [z1 - 0.03, 0.05], [z1 - 0.03, -0.01], ['q', 0.2, -0.0, 0.17, 0.02]], 0.002, sx * 0.0222, 0.0005); // side panels
  profile(g, rubber, [[z1 - 0.004, 0.068], [z1 + 0.018, 0.068], [z1 + 0.018, -0.07], ['q', z1 + 0.016, -0.078, z1 + 0.004, -0.078], [z1 - 0.004, -0.07]], 0.05, 0, 0.005);
  for (let i = 0; i < 5; i++) box(g, slot, 0.051, 0.002, 0.004, 0, -0.05 + i * 0.028, z1 + 0.014);
  tube(g, p.metal, 0.006, 0.012, -0.026, -0.03, 0.16 + len * 0.6, 8); // sling swivel
}

/** Side-folding tubular stock (AK pattern): a hinge block, a top tube, an angled lower strut and a plate butt. */
function folderStock(g: Group, p: Paint): void {
  profile(g, p.metal, [[0.098, 0.04], [0.13, 0.04], [0.13, -0.03], [0.098, -0.03]], 0.05, 0, 0.003);
  tube(g, p.metal, 0.009, 0.056, 0, 0.0, 0.124, 14).rotation.set(0, 0, Math.PI / 2); // hinge
  span(g, p.metal, 0.014, 0.014, 0, 0.032, 0.128, 0.33);
  limb(g, p.metal, new Vector3(0, -0.024, 0.13), new Vector3(0, -0.06, 0.32), 0.0075, 0.0075, 12);
  profile(g, p.metal, [[0.315, 0.046], [0.335, 0.046], [0.335, -0.074], ['q', 0.333, -0.08, 0.325, -0.08], [0.315, -0.074]], 0.042, 0, 0.004);
  profile(g, rubber, [[0.335, 0.044], [0.346, 0.044], [0.346, -0.074], ['q', 0.345, -0.08, 0.338, -0.08], [0.335, -0.076]], 0.044, 0, 0.004);
  profile(g, rubber, [[0.17, 0.04], [0.29, 0.042], [0.29, 0.026], [0.17, 0.026]], 0.026, 0, 0.004); // cheek wrap
}

/** Folding polymer stock (SCAR pattern): a deep triangular butt with a hollow lower, a raised cheek riser and a thick pad. */
function scarStock(g: Group, p: Paint): void {
  profile(g, p.metal, [[0.105, 0.062], [0.14, 0.062], [0.14, -0.004], [0.105, -0.004]], 0.048, 0, 0.003); // hinge block
  tube(g, p.metal, 0.008, 0.052, -0.004, 0.03, 0.13, 14);
  profile(g, p.furniture, [
    [0.14, 0.06], [0.34, 0.06], ['q', 0.35, 0.06, 0.35, 0.05], [0.35, -0.074], ['q', 0.35, -0.084, 0.34, -0.084],
    [0.31, -0.084], ['q', 0.2, -0.03, 0.14, -0.004],
  ], 0.044, 0, 0.006, [[[0.21, 0.022], [0.31, 0.022], [0.31, -0.054], ['q', 0.25, -0.026, 0.21, 0.004]]]);
  for (const sx of [-1, 1]) for (let i = 0; i < 6; i++) box(g, p.furnitureDark, 0.002, 0.012, 0.004, sx * 0.0222, 0.042, 0.16 + i * 0.012); // grip ribs at the hinge
  profile(g, p.furnitureDark, [[0.17, 0.06], [0.32, 0.06], [0.32, 0.078], ['q', 0.3, 0.084, 0.27, 0.084], [0.19, 0.08], ['q', 0.17, 0.076, 0.17, 0.066]], 0.036, 0, 0.005); // cheek riser
  box(g, p.metal, 0.006, 0.01, 0.018, 0.022, 0.07, 0.31); // riser lever
  profile(g, rubber, [[0.35, 0.058], [0.366, 0.058], [0.366, -0.078], ['q', 0.364, -0.086, 0.354, -0.086], [0.35, -0.08]], 0.05, 0, 0.005);
  for (let i = 0; i < 5; i++) box(g, slot, 0.051, 0.002, 0.004, 0, -0.062 + i * 0.026, 0.362);
}

/** Folding wire stock (SMG): two rods and a butt plate. */
function wireStock(g: Group, p: Paint): void {
  tube(g, p.metal, 0.013, 0.05, 0, 0.034, 0.115, 12);
  for (const y of [0.046, -0.006]) span(g, p.metal, 0.007, 0.007, 0, y, 0.12, 0.31);
  span(g, p.metal, 0.03, 0.007, 0, 0.046, 0.3, 0.31);
  box(g, rubber, 0.04, 0.085, 0.016, 0, 0.02, 0.318);
  box(g, p.metal, 0.012, 0.012, 0.012, 0, -0.006, 0.13); // hinge
}

/** The SMG's side-folding skeleton stock: a hinge, a thick arm, then a fork out to a narrow butt. */
function skeletonStock(g: Group, p: Paint): void {
  profile(g, p.metal, [[0.106, 0.06], [0.128, 0.06], [0.132, 0.056], [0.132, 0.01], [0.128, 0.006], [0.106, 0.006]], 0.038, 0, 0.003);
  tube(g, p.metal, 0.0085, 0.052, -0.017, 0.034, 0.134, 18).rotation.set(0, 0, 0); // hinge pin
  for (const y of [0.012, 0.056]) tube(g, opticGrey, 0.0055, 0.003, -0.017, y + (y > 0.03 ? 0.005 : -0.005), 0.134, 14).rotation.set(0, 0, 0);
  // Arm and fork in one moulding, open in the middle.
  profile(g, p.furniture, [
    [0.13, 0.056], [0.17, 0.056], ['q', 0.19, 0.056, 0.205, 0.05], [0.222, 0.045], [0.336, 0.05], [0.346, 0.046], [0.346, -0.068], [0.336, -0.074],
    [0.322, -0.07], [0.204, 0.006], ['q', 0.19, 0.012, 0.17, 0.012], [0.13, 0.012],
  ], 0.027, 0, 0.005, [[[0.232, 0.03], [0.32, 0.035], ['q', 0.328, 0.035, 0.328, 0.028], [0.328, -0.044], ['q', 0.327, -0.052, 0.319, -0.048], [0.224, 0.013], ['q', 0.214, 0.022, 0.232, 0.03]]]);
  for (const sx of [-1, 1]) {
    profile(g, p.furnitureDark, [[0.14, 0.046], [0.182, 0.046], [0.194, 0.04], [0.194, 0.022], [0.14, 0.022]], 0.002, sx * 0.0136, 0.0006);
    profile(g, slot, rounded(0.016, 0.008, 0.003, 0.152, 0.034), 0.0012, sx * 0.0148, 0); // sling slot
  }
  profile(g, rubber, [[0.345, 0.05], [0.357, 0.05], [0.359, 0.046], [0.359, -0.07], [0.355, -0.076], [0.345, -0.076]], 0.036, 0, 0.004);
  for (let i = 0; i < 9; i++) box(g, slot, 0.037, 0.0018, 0.003, 0, -0.064 + i * 0.013, 0.3585);
}

/** The stock chosen in the Armoury, or the gun's own (`own`) for the standard one. */
function pickStock(g: Group, p: Paint, own: () => void): void {
  if (stockPick === 'light') wireStock(g, p);
  else if (stockPick === 'heavy') chassisStock(g, p);
  else own();
}

/** Precision chassis stock: a skeletonised aluminium frame with a tall adjustable cheek piece, a thick pad and a folded rear monopod. */
function chassisStock(g: Group, p: Paint): void {
  // Hinge block where it folds off the receiver.
  profile(g, p.metal, [[0.098, 0.056], [0.13, 0.056], [0.13, -0.012], [0.098, -0.012]], 0.04, 0, 0.003);
  tube(g, p.metal, 0.008, 0.044, 0, 0.0, 0.124, 14).rotation.set(0, 0, Math.PI / 2);
  // The frame: a top beam, a sloping lower leg and the butt upright, with lightening windows.
  profile(g, p.furniture, [
    [0.128, 0.052], [0.352, 0.052], ['q', 0.362, 0.052, 0.362, 0.04], [0.362, -0.07], ['q', 0.362, -0.084, 0.348, -0.084],
    [0.31, -0.084], ['q', 0.22, -0.06, 0.15, -0.028], ['q', 0.13, -0.018, 0.128, 0.0],
  ], 0.034, 0, 0.004, [
    [[0.15, 0.036], [0.236, 0.036], [0.236, -0.026], ['q', 0.19, -0.016, 0.152, 0.0]],
    [[0.252, 0.036], [0.338, 0.036], ['q', 0.344, 0.036, 0.344, 0.03], [0.344, -0.062], [0.316, -0.066], ['q', 0.28, -0.052, 0.252, -0.036]],
  ]);
  // Cheek piece on two posts, with its adjuster knob.
  profile(g, p.furnitureDark, [[0.17, 0.066], ['q', 0.22, 0.082, 0.33, 0.084], ['q', 0.342, 0.084, 0.342, 0.074], [0.342, 0.064], [0.17, 0.062]], 0.032, 0, 0.006);
  for (const z of [0.205, 0.305]) tube(g, p.metal, 0.004, 0.012, 0, 0.058, z, 10).rotation.set(0, 0, 0);
  tube(g, p.metal, 0.007, 0.01, 0.021, 0.058, 0.255, 14).rotation.set(0, 0, Math.PI / 2);
  // Recoil pad, adjustable for length.
  profile(g, rubber, [[0.36, 0.05], [0.384, 0.05], [0.384, -0.08], ['q', 0.382, -0.088, 0.372, -0.088], [0.36, -0.082]], 0.05, 0, 0.006);
  for (let i = 0; i < 5; i++) box(g, slot, 0.051, 0.002, 0.004, 0, -0.065 + i * 0.026, 0.38);
  // Rear monopod, folded up under the stock, with its knurled wheel.
  tube(g, p.metal, 0.0065, 0.07, 0, -0.09, 0.3, 14).rotation.set(0, 0, 0);
  tube(g, p.metal, 0.011, 0.012, 0, -0.07, 0.3, 18).rotation.set(0, 0, 0);
  tube(g, rubber, 0.01, 0.01, 0, -0.128, 0.3, 14).rotation.set(0, 0, 0);
}

/** An octagonal M-LOK handguard from z0 back to z1 front: crisp flats with chamfered edges, M-LOK slots, its top rail and a chamfered end ring. */
function octaGuard(g: Group, p: Paint, z0: number, z1: number, r = 0.028): void {
  section(g, p.guard, polygon(8, r / Math.cos(Math.PI / 8) * 0.98, 0, 0.03), z1, z0, 0.003, [polygon(8, r * 0.82, 0, 0.03)]);
  rail(g, p.metal, 0.063, z1 + 0.005, z0 - 0.005);
  const flat = r * Math.tan(Math.PI / 8) * 1.6;
  for (let z = z0 - 0.05; z > z1 + 0.035; z -= 0.055) {
    for (const sx of [-1, 1]) {
      section(g, slot, rounded(0.003, flat * 0.7, 0.001, sx * r * 0.98, 0.03), z - 0.034, z, 0);
      const m = section(g, slot, rounded(0.003, flat * 0.7, 0.001, 0, 0), z - 0.034, z, 0);
      m.rotation.z = sx * Math.PI / 4;
      m.position.set(sx * r * 0.7, 0.03 - r * 0.7, 0);
    }
    section(g, slot, rounded(flat * 0.7, 0.003, 0.001, 0, 0.03 - r + 0.0005), z - 0.034, z, 0);
  }
  section(g, p.metal, polygon(8, r / Math.cos(Math.PI / 8) + 0.002, 0, 0.03), z1 - 0.004, z1 + 0.01, 0.0025, [polygon(8, 0.016, 0, 0.03)]);
}

/**
 * A slim free-float M-LOK handguard (the AR's): a rounded box hugging the
 * barrel, flush with the receiver's top rail, with rows of long round-ended
 * accessory slots down each side and along the bottom, a QD sling socket,
 * a top rail its full length and a thin end cap.
 */
function mlokGuard(g: Group, p: Paint, z0: number, z1: number): void {
  const w = 0.044;
  const h = 0.05;
  const cy = 0.033;
  section(g, p.guard, rounded(w, h, 0.012, 0, cy), z1, z0, 0.0025, [rounded(w - 0.006, h - 0.006, 0.009, 0, cy)]);
  rail(g, p.metal, 0.0635, z1 + 0.004, z0 - 0.002);
  // Slots: long, round-ended, set into the side faces, staggered between two rows.
  const slotLen = 0.034;
  for (let z = z0 - 0.03, i = 0; z - slotLen > z1 + 0.02; z -= 0.046, i++) {
    for (const sx of [-1, 1]) {
      profile(g, slot, rounded(slotLen, 0.0075, 0.0037, z - slotLen / 2, cy + 0.004), 0.0016, sx * (w / 2 + 0.0021), 0.0004);
      if (i % 2 === 0) profile(g, slot, rounded(slotLen * 0.6, 0.006, 0.003, z - slotLen * 0.5, cy - 0.014), 0.0016, sx * (w / 2 + 0.0019), 0.0004);
    }
    section(g, slot, rounded(0.0075, 0.0016, 0.0007, 0, cy - h / 2 - 0.0022), z - slotLen, z, 0); // along the bottom
  }
  // Barrel nut showing at the back, end cap at the front, and a QD socket near the back on each side.
  section(g, p.metal, rounded(w + 0.003, h + 0.003, 0.013, 0, cy), z1 - 0.002, z1 + 0.008, 0.0015, [rounded(0.026, 0.026, 0.012, 0, 0.03)]);
  for (const sx of [-1, 1]) {
    const qd = tube(g, p.metal, 0.0055, 0.004, sx * (w / 2 + 0.0015), cy - 0.002, z0 - 0.012, 14);
    qd.rotation.set(0, 0, Math.PI / 2);
    disc(g, slot, 0.003, sx * (w / 2 + 0.0036), cy - 0.002, z0 - 0.012, true, 10).rotation.set(0, sx * Math.PI / 2, 0);
  }
}

/** A folded bipod under the front of the handguard. */
function bipod(g: Group, p: Paint, front: number): void {
  box(g, p.metal, 0.03, 0.018, 0.03, 0, -0.004, front + 0.02);
  for (const s of [-1, 1]) span(g, p.metal, 0.008, 0.009, s * 0.011, -0.014, front + 0.03, front + 0.24);
  for (const s of [-1, 1]) box(g, rubber, 0.012, 0.012, 0.02, s * 0.011, -0.014, front + 0.25);
}

/**
 * Each gun's receiver, stock, handguard and barrel (the sight, muzzle
 * device, magazine, laser, light and foregrip are added the same way on all).
 */
const BODIES: Record<WeaponId, (g: Group, p: Paint, f: Frame) => void> = {
  carbine(g, p, f) {
    const black = p.metal;
    // An AR set as a real one is shaped, about an inch across, not a slab.
    // Upper receiver: flat top, a chamfered nose, the front pivot lug hanging under it,
    // and the rear sloping down under the charging handle.
    profile(g, black, [[-0.147, 0.016], [-0.147, 0.054], [-0.141, 0.0605], [0.1, 0.0605], [0.106, 0.055], [0.106, 0.03], ['q', 0.104, 0.014, 0.094, 0.012], [-0.088, 0.012], ['q', -0.096, 0.003, -0.104, 0.003], ['q', -0.112, 0.004, -0.114, 0.012], [-0.14, 0.012]], 0.03, 0, 0.0028);
    // Right side: the raised housing round the ejection port and forward assist, with the brass deflector behind.
    profile(g, black, [[-0.04, 0.02], [0.088, 0.02], ['q', 0.096, 0.03, 0.092, 0.058], [-0.032, 0.058], ['q', -0.042, 0.04, -0.04, 0.02]], 0.008, 0.0175, 0.0022);
    profile(g, black, [[0.044, 0.04], [0.064, 0.04], [0.07, 0.06], [0.05, 0.062]], 0.012, 0.022, 0.002); // brass deflector
    ejectionPort(g, p, 0.0215);
    const fa = tube(g, black, 0.0075, 0.034, 0.024, 0.046, 0.074, 14, 0.0085); // forward assist, angled back
    fa.rotation.set(Math.PI / 2, 0, 0.5);
    disc(g, p.metal, 0.0072, 0.031, 0.05, 0.09, true, 14);
    // Charging handle: the T at the back of the rail, latch on the left.
    profile(g, black, [[0.104, 0.054], [0.128, 0.054], ['q', 0.132, 0.058, 0.128, 0.062], [0.104, 0.062]], 0.04, 0, 0.002);
    box(g, black, 0.012, 0.007, 0.016, -0.024, 0.058, 0.122);
    rail(g, black, 0.067, -0.142, 0.1);
    for (let z = -0.13, i = 1; z < 0.095; z += 0.0105 * 4, i += 4) box(g, opticGrey, 0.0225, 0.0015, 0.0012, 0, 0.0728, z); // rail slot numbers
    // Lower receiver: the body over the trigger, cut away underneath ahead of the guard, the
    // rear curving up into the buffer tube's boss, the front pivot lug.
    profile(g, black, [[-0.1, 0.012], [0.098, 0.012], ['q', 0.11, 0.012, 0.112, 0.024], [0.112, 0.048], [0.12, 0.048], [0.12, 0.006], ['q', 0.116, -0.012, 0.098, -0.022],
      ['q', 0.09, -0.028, 0.08, -0.03], [0.064, -0.03], [-0.014, -0.03], ['q', -0.02, -0.02, -0.026, -0.006], [-0.1, -0.006]], 0.032, 0, 0.0028);
    // The magwell, flaring out at the bottom lip, with the grip-groove front.
    profile(g, black, [[-0.104, 0.0], [-0.016, 0.0], [-0.016, -0.066], ['q', -0.015, -0.076, -0.006, -0.083], [-0.006, -0.088], [-0.03, -0.088], [-0.106, -0.088], ['q', -0.118, -0.088, -0.115, -0.076], ['q', -0.104, -0.052, -0.104, -0.03]], 0.036, 0, 0.004);
    profile(g, black, [[-0.115, -0.08], [-0.004, -0.08], [-0.004, -0.09], [-0.115, -0.09]], 0.04, 0, 0.0025); // flared lip
    for (let i = 0; i < 5; i++) box(g, slot, 0.026, 0.0022, 0.003, 0, -0.03 - i * 0.009, -0.1066 + i * 0.0003);
    // Raised fences round the magazine release (right) and the bolt catch (left).
    for (const sx of [-1, 1]) profile(g, black, [[-0.02, -0.002], [-0.004, -0.002], [-0.004, -0.032], ['q', -0.01, -0.04, -0.02, -0.032]], 0.004, sx * 0.0175, 0.0012);
    box(g, black, 0.005, 0.01, 0.01, 0.0195, -0.018, -0.012); // magazine release button
    // Bolt catch paddle on the left, ribbed.
    profile(g, black, [[-0.032, 0.022], [-0.018, 0.022], [-0.016, 0.004], [-0.03, -0.004]], 0.004, -0.0185, 0.001);
    for (let i = 0; i < 3; i++) box(g, slot, 0.0042, 0.0012, 0.009, -0.0205, 0.006 + i * 0.005, -0.024);
    // Takedown and pivot pins, with their detent heads.
    for (const sx of [-1, 1]) for (const [z, y] of [[-0.104, 0.004], [0.092, 0.004]] as const) {
      const pin = tube(g, opticGrey, 0.0042, 0.003, sx * 0.0168, y, z, 12);
      pin.rotation.set(0, 0, Math.PI / 2);
    }
    // Hammer and trigger pins above the guard, and the seam between upper and lower.
    for (const sx of [-1, 1]) {
      for (const z of [0.006, 0.03]) disc(g, opticGrey, 0.0022, sx * 0.0165, -0.012, z, true, 8).rotation.set(0, sx * Math.PI / 2, 0);
      span(g, slot, 0.0012, 0.0022, sx * 0.0162, 0.0122, -0.095, 0.1);
    }
    pickStock(g, p, () => carbineStock(g, p));
    mlokGuard(g, p, -0.15, f.guardFront);
    box(g, rubber, 0.006, 0.014, 0.03, 0.03, 0.006, -0.3); // pressure pad
    tube(g, black, 0.0105, f.guardFront - f.barrelEnd, 0, 0.03, (f.guardFront + f.barrelEnd) / 2, 16, 0.0095); // barrel, a little taper
    tube(g, black, 0.0125, 0.012, 0, 0.03, f.guardFront - 0.008, 14); // barrel shoulder out of the guard
  },
  smg(g, p, f) {
    // A slab-sided .45: a tall upper with the barrel low in its nose, and a deep lower
    // raked back to the magazine, its rear edge serving as the front of the trigger guard.
    const black = p.metal;
    const top = 0.0625;
    // Core, seen in the seams between the outer shells.
    profile(g, slot, [[-0.262, 0.004], [-0.262, 0.058], [0.1, 0.058], [0.1, 0.016], [-0.03, 0.016], [0.006, -0.094], [0.0, -0.1], [-0.124, -0.1], [-0.16, -0.018], [-0.176, 0.004]], 0.035, 0, 0.001);
    // Upper shell: runs the whole length, notched round the ejection port on the right.
    const upper: ProfilePt[] = [[-0.266, 0.0465], [-0.266, top - 0.003], [-0.263, top], [0.104, top], [0.108, top - 0.004], [0.108, 0.013], [-0.012, 0.013], [-0.022, 0.018], [-0.034, 0.034], [-0.054, 0.0375], [-0.196, 0.0375], [-0.208, 0.0465]];
    profile(g, black, upper, 0.02, -0.0115, 0.0022);
    const port: ProfilePt[] = [[-0.168, 0.0395], [-0.115, 0.0395], [-0.115, top - 0.0022], [-0.168, top - 0.0022]];
    profile(g, black, upper, 0.02, 0.0115, 0.0022, [port]);
    // Inside the port: the dark chamber, the bolt's face and its extractor.
    box(g, slot, 0.004, 0.024, 0.056, 0.0085, 0.05, -0.1415);
    box(g, opticGrey, 0.007, 0.013, 0.02, 0.0115, 0.049, -0.126);
    box(g, brass, 0.004, 0.008, 0.016, 0.0115, 0.049, -0.144);
    box(g, black, 0.005, 0.003, 0.056, 0.0205, 0.038, -0.1415); // lip under it
    rail(g, black, 0.067, -0.262, 0.1);
    // Nose: the lower front shell round the barrel, its accessory slot, and the hand stop hanging below.
    profile(g, black, [[-0.272, 0.004], [-0.272, 0.042], [-0.269, 0.045], [-0.21, 0.045], [-0.194, 0.0355], [-0.19, 0.0355], [-0.212, 0.001], [-0.254, 0.001], [-0.2555, -0.02], [-0.262, -0.033], [-0.266, -0.034], [-0.269, -0.02]], 0.0435, 0, 0.0024);
    // The lower: one deep raked slab, magazine well at the bottom.
    profile(g, black, [
      [-0.2085, 0.001], [-0.188, 0.0355], [-0.066, 0.0355], ['q', -0.05, 0.034, -0.045, 0.02], [-0.0145, -0.088], [-0.0145, -0.105],
      [-0.076, -0.105], [-0.082, -0.099], [-0.118, -0.099], [-0.123, -0.105], [-0.128, -0.105], [-0.131, -0.094],
      [-0.162, -0.022], ['q', -0.169, -0.001, -0.182, 0.001],
    ], 0.042, 0, 0.0024);
    // Rear frame: the strut down the back of the lower, ending in the lug by the grip.
    profile(g, black, [[-0.041, 0.028], [-0.034, 0.028], [-0.016, 0.011], [-0.015, -0.01], [0.012, -0.086], ['q', 0.018, -0.1, 0.006, -0.105], [-0.0115, -0.105], [-0.0115, -0.088]], 0.04, 0, 0.0024);
    for (const sx of [-1, 1]) {
      const x = sx * 0.0212;
      // Raised magazine-well panel with a dark seam round it, and the long recess behind.
      const panel: ProfilePt[] = [[-0.133, 0.0], ['q', -0.136, 0.006, -0.128, 0.0065], [-0.076, 0.0065], ['q', -0.07, 0.006, -0.0675, 0.0], [-0.0475, -0.07], ['q', -0.046, -0.0765, -0.052, -0.0765], [-0.104, -0.0765], ['q', -0.11, -0.076, -0.112, -0.07]];
      profile(g, slot, panel, 0.0008, x, 0);
      profile(g, black, panel.map((q) => (q[0] === 'q' ? ['q', q[1] * 0.965 - 0.0032, q[2] * 0.965 - 0.0012, q[3] * 0.965 - 0.0032, q[4] * 0.965 - 0.0012] : [q[0] * 0.965 - 0.0032, q[1] * 0.965 - 0.0012]) as ProfilePt), 0.0022, x + sx * 0.0004, 0.0007);
      profile(g, slot, [[-0.047, -0.041], [-0.038, -0.034], [-0.021, -0.084], [-0.027, -0.089], [-0.0325, -0.086]], 0.001, x, 0);
      profile(g, slot, rounded(0.031, 0.0055, 0.0012, -0.247, 0.03), 0.0012, sx * 0.022, 0); // nose slot
      // Body screws: a proud washer, the head and its hex socket.
      const screw = (z: number, y: number, r: number, xx = x): void => {
        const seat = tube(g, black, r * 1.2, 0.002, xx + sx * 0.0005, y, z, 20);
        seat.rotation.set(0, 0, Math.PI / 2);
        const head = tube(g, opticGrey, r * 0.85, 0.0028, xx + sx * 0.0009, y, z, 16);
        head.rotation.set(0, 0, Math.PI / 2);
        disc(g, slot, r * 0.45, xx + sx * 0.0024, y, z, true, 6).rotation.set(0, (sx * Math.PI) / 2, 0);
      };
      screw(-0.044, 0.05, 0.0062);
      screw(-0.196, 0.054, 0.0058);
      screw(0.088, 0.05, 0.005);
      screw(-0.176, 0.02, 0.005);
      screw(-0.101, -0.014, 0.005, x + sx * 0.001);
      screw(-0.082, -0.066, 0.005, x + sx * 0.001);
      screw(-0.063, -0.09, 0.0058);
      screw(0.002, -0.092, 0.006, sx * 0.0202);
      screw(-0.218, 0.017, 0.0032, sx * 0.022);
      screw(-0.264, 0.017, 0.0032, sx * 0.022);
      // Magazine release: a square button in a raised fence.
      const fence = box(g, black, 0.003, 0.021, 0.018, x + sx * 0.0004, -0.013, -0.1465, 0.36);
      fence.castShadow = false;
      box(g, slot, 0.0012, 0.0155, 0.0125, x + sx * 0.0018, -0.013, -0.1465, 0.36);
      box(g, opticGrey, 0.0024, 0.011, 0.008, x + sx * 0.0018, -0.013, -0.1465, 0.36);
    }
    // Charging handle folded along the left of the upper: a bent lever on its pivot.
    profile(g, black, [[-0.236, 0.05], [-0.226, 0.056], [-0.176, 0.056], [-0.168, 0.05], [-0.178, 0.047], [-0.222, 0.047]], 0.005, -0.0245, 0.0014);
    box(g, black, 0.012, 0.009, 0.012, -0.029, 0.0515, -0.231, 0, 0.35, 0);
    // Housing over the trigger, and the bar that ties the foot of the grip to the lower.
    profile(g, black, [[-0.008, 0.016], [0.12, 0.016], [0.122, -0.018], ['q', 0.12, -0.03, 0.108, -0.031], [0.008, -0.031], ['q', -0.002, -0.028, -0.005, -0.012]], 0.031, 0, 0.003);
    profile(g, black, [[0.004, -0.096], [0.012, -0.098], [0.078, -0.137], [0.078, -0.146], [0.07, -0.146], [0.002, -0.105]], 0.015, 0, 0.002);
    // Stub barrel out of the nose, with its thread collar.
    tube(g, black, 0.0088, f.guardFront - f.barrelEnd + 0.012, 0, 0.03, (f.guardFront + f.barrelEnd) / 2, 18);
    tube(g, black, 0.0135, 0.006, 0, 0.03, f.guardFront - 0.002, 20);
    tube(g, opticGrey, 0.0102, 0.008, 0, 0.03, f.barrelEnd + 0.012, 18);
    pickStock(g, p, () => skeletonStock(g, p));
  },
  shotgun(g, p, f) {
    const black = p.metal;
    // Stamped receiver: flat sides with the long dimple ridge, the front
    // trunnion rivets, and a rounded dust cover on top stepped up at the back.
    profile(g, black, [[-0.2, -0.032], [0.1, -0.032], [0.1, 0.04], [-0.2, 0.04]], 0.05, 0, 0.003);
    const cover = tube(g, black, 0.025, 0.24, 0, 0.04, -0.03, 24);
    cover.scale.set(1, 1, 0.75);
    profile(g, black, [[0.06, 0.04], [0.1, 0.04], [0.1, 0.06], ['q', 0.08, 0.064, 0.06, 0.058]], 0.05, 0, 0.003); // rear sight block
    span(g, black, 0.034, 0.008, 0, 0.06, -0.15, 0.09); // rail base on the cover
    rail(g, black, 0.067, -0.15, 0.09);
    for (const sx of [-1, 1]) {
      span(g, black, 0.003, 0.008, sx * 0.0262, -0.012, -0.16, 0.08); // pressed ridge
      for (const [z, y] of [[-0.18, 0.02], [-0.18, -0.02], [-0.16, 0.02], [-0.16, -0.02], [0.08, -0.02]] as const) disc(g, opticGrey, 0.003, sx * 0.0256, y, z, true, 10).rotation.set(0, sx * Math.PI / 2, 0);
    }
    // The long safety lever over the right side, and the charging handle on the carrier.
    profile(g, black, [[-0.06, 0.034], [0.07, 0.034], [0.075, 0.026], [0.02, 0.022], [-0.06, 0.026]], 0.003, 0.0262, 0.0008);
    box(g, black, 0.005, 0.012, 0.014, 0.03, 0.03, 0.074);
    box(g, slot, 0.002, 0.012, 0.07, 0.0258, 0.036, -0.03); // ejection port under the lever
    const ch = tube(g, black, 0.006, 0.026, 0.038, 0.036, -0.12, 12);
    ch.rotation.set(0, 0, Math.PI / 2);
    tube(g, black, 0.009, 0.014, 0.052, 0.036, -0.12, 14).rotation.set(0, 0, Math.PI / 2);
    // Magazine catch paddle behind the magwell (no magwell: the magazine rocks in).
    box(g, black, 0.02, 0.026, 0.008, 0, -0.04, -0.008, 0.3);
    // Front trunnion block, gas block with its tube, and a quad-rail handguard.
    profile(g, black, [[-0.23, -0.02], [-0.2, -0.02], [-0.2, 0.04], [-0.23, 0.036]], 0.046, 0, 0.003);
    octaGuard(g, p, -0.23, f.guardFront, 0.033);
    tube(g, black, 0.009, -0.23 - f.guardFront, 0, 0.056, (f.guardFront - 0.23) / 2, 14); // gas tube
    profile(g, black, [[f.guardFront - 0.06, 0.0], [f.guardFront - 0.01, 0.0], [f.guardFront - 0.01, 0.072], [f.guardFront - 0.045, 0.072], [f.guardFront - 0.06, 0.06]], 0.03, 0, 0.003); // gas block / front sight base
    box(g, black, 0.003, 0.014, 0.003, 0, 0.08, f.guardFront - 0.03);
    // Thick barrel.
    tube(g, black, 0.0145, f.guardFront - f.barrelEnd, 0, 0.03, (f.guardFront + f.barrelEnd) / 2, 18);
    tube(g, black, 0.018, 0.02, 0, 0.03, f.barrelEnd + 0.03, 18); // muzzle thread collar
    pickStock(g, p, () => folderStock(g, p));
  },
  battle(g, p, f) {
    const black = p.metal;
    // One long aluminium upper running from the stock hinge to the gas block,
    // stepped narrower where it becomes the handguard, rail along its whole top.
    profile(g, black, [[f.guardFront - 0.01, 0.014], [-0.24, 0.014], [-0.22, 0.004], [0.11, 0.004], [0.11, 0.064], [f.guardFront - 0.01, 0.064]], 0.05, 0, 0.003);
    span(g, black, 0.042, 0.03, 0, 0.044, f.guardFront, -0.22); // forend body
    rail(g, black, 0.067, f.guardFront + 0.005, 0.105);
    // Side and bottom rail sections at the front.
    for (const sx of [-1, 1]) {
      const r = new Group();
      rail(r, black, 0, f.guardFront + 0.02, -0.36);
      r.rotation.z = (sx * Math.PI) / 2;
      r.position.set(sx * 0.026, 0.034, 0);
      g.add(r);
      for (let z = -0.25; z > -0.36; z -= 0.024) box(g, slot, 0.002, 0.016, 0.012, sx * 0.0252, 0.034, z); // vents
    }
    // Charging handle on the left, reaching out of its slot.
    span(g, slot, 0.002, 0.008, -0.0256, 0.046, -0.24, 0.02);
    box(g, black, 0.026, 0.012, 0.012, -0.036, 0.046, -0.16);
    box(g, black, 0.01, 0.018, 0.016, -0.048, 0.046, -0.16);
    ejectionPort(g, p, 0.0258);
    // Polymer lower: a deep, ribbed housing with a flared magwell.
    profile(g, p.furniture, [[-0.12, 0.006], [0.1, 0.006], [0.1, -0.016], ['q', 0.095, -0.03, 0.08, -0.03], [-0.02, -0.03], [-0.02, -0.07], ['q', -0.02, -0.08, -0.03, -0.08],
      [-0.115, -0.08], ['q', -0.126, -0.08, -0.124, -0.068], [-0.12, -0.03]], 0.054, 0, 0.005);
    for (const sx of [-1, 1]) for (let i = 0; i < 4; i++) box(g, p.furnitureDark, 0.002, 0.004, 0.07, sx * 0.0274, -0.04 - i * 0.01, -0.068);
    box(g, black, 0.004, 0.02, 0.012, -0.0285, -0.01, -0.01); // bolt release
    // Gas block with its regulator, and a flip-up front sight on the rail.
    tube(g, black, 0.017, 0.035, 0, 0.03, f.guardFront - 0.02, 16);
    tube(g, black, 0.007, 0.02, 0.018, 0.03, f.guardFront - 0.02, 10).rotation.set(0, 0, Math.PI / 2);
    tube(g, black, 0.012, f.guardFront - f.barrelEnd, 0, 0.03, (f.guardFront + f.barrelEnd) / 2, 16, 0.011);
    pickStock(g, p, () => scarStock(g, p));
  },
  lmg(g, p, f) {
    const black = p.metal;
    // Square stamped receiver with ribs pressed down its sides.
    profile(g, black, [[-0.2, -0.028], [0.11, -0.028], [0.11, 0.046], [-0.2, 0.046]], 0.068, 0, 0.004);
    for (const sx of [-1, 1]) {
      for (const y of [0.032, 0.0]) span(g, black, 0.004, 0.007, sx * 0.0345, y, -0.19, 0.1);
      for (let z = -0.18; z < 0.1; z += 0.045) disc(g, opticGrey, 0.0032, sx * 0.0352, -0.016, z, true, 10).rotation.set(0, sx * Math.PI / 2, 0);
    }
    // Feed cover hinged at the back, ribbed on top, its latch at the rear and the rail along it.
    profile(g, p.guard, [[-0.19, 0.046], [0.07, 0.046], [0.07, 0.058], ['q', 0.06, 0.062, 0.04, 0.062], [-0.17, 0.062], [-0.19, 0.056]], 0.066, 0, 0.004);
    for (let z = -0.16; z < 0.05; z += 0.03) box(g, black, 0.06, 0.003, 0.006, 0, 0.0625, z);
    tube(g, black, 0.006, 0.07, 0, 0.05, 0.075, 12).rotation.set(0, 0, Math.PI / 2); // hinge pin
    box(g, black, 0.03, 0.01, 0.018, 0, 0.052, 0.088); // latch
    span(g, black, 0.03, 0.008, 0, 0.062, 0.04, 0.105); // rail extension over the latch
    rail(g, black, 0.067, -0.15, 0.1);
    // Feed tray on the left with the belt of linked rounds going in.
    profile(g, black, [[-0.11, 0.008], [-0.02, 0.008], [-0.02, 0.046], [-0.11, 0.046]], 0.016, -0.04, 0.003);
    for (let i = 0; i < 4; i++) {
      const z = -0.098 + i * 0.024;
      tube(g, brass, 0.0055, 0.04, -0.055 - i * 0.004, 0.026 - i * 0.008, z, 10).rotation.set(0, 0, Math.PI / 2);
      box(g, opticGrey, 0.04, 0.008, 0.004, -0.055 - i * 0.004, 0.026 - i * 0.008, z + 0.008);
    }
    // Brass chute on the right, charging handle, ejection port underneath.
    box(g, black, 0.006, 0.02, 0.03, 0.04, 0.0, -0.16);
    box(g, black, 0.024, 0.006, 0.008, 0.05, 0.0, -0.175);
    box(g, slot, 0.04, 0.004, 0.05, 0, -0.0295, -0.05);
    // Heat shield: a perforated half-shroud over the barrel.
    tube(g, p.guard, 0.025, 0.22, 0, 0.032, -0.31, 20);
    for (let z = -0.22; z > -0.41; z -= 0.03) for (const a of [-1.1, -0.55, 0, 0.55, 1.1]) {
      const h = disc(g, slot, 0.0055, Math.sin(a) * 0.0253, 0.032 + Math.cos(a) * 0.0253, z, true, 10);
      h.rotation.set(-Math.PI / 2, a, 0, 'YXZ');
    }
    box(g, black, 0.05, 0.03, 0.04, 0, 0.03, -0.205); // barrel trunnion block
    // Carry handle standing over the barrel.
    for (const z of [-0.26, -0.36]) box(g, black, 0.008, 0.04, 0.012, 0, 0.065, z);
    tube(g, rubber, 0.009, 0.12, 0, 0.085, -0.31, 14);
    // Barrel, gas tube and block underneath, front sight post.
    tube(g, black, 0.013, f.guardFront - f.barrelEnd + 0.12, 0, 0.03, (f.guardFront - 0.12 + f.barrelEnd) / 2, 14);
    tube(g, black, 0.011, 0.2, 0, -0.002, -0.3, 12); // gas cylinder
    profile(g, black, [[f.guardFront - 0.04, -0.016], [f.guardFront + 0.01, -0.016], [f.guardFront + 0.01, 0.05], [f.guardFront - 0.02, 0.07], [f.guardFront - 0.04, 0.07]], 0.024, 0, 0.003);
    box(g, black, 0.003, 0.016, 0.003, 0, 0.082, f.guardFront - 0.02);
    // Front rail bracket over the gas block, then the bipod.
    rail(g, black, 0.067, f.guardFront - 0.01, f.guardFront + 0.1);
    box(g, black, 0.034, 0.03, 0.1, 0, 0.05, f.guardFront + 0.05);
    bipod(g, p, f.guardFront);
    pickStock(g, p, () => fixedStock(g, p, 0.19));
  },
  launcher(g, p, f) {
    const black = p.metal;
    const y = TUBE_Y;
    const r = TUBE_R;
    const back = 0.42;
    // The launch tube, olive with a dark band at each end, flared at the front and back.
    const len = back - f.barrelEnd;
    tube(g, p.guard, r, len, 0, y, (back + f.barrelEnd) / 2, 24);
    tube(g, black, r + 0.012, 0.07, 0, y, f.barrelEnd + 0.035, 24, r + 0.006);
    tube(g, black, r + 0.01, 0.06, 0, y, back - 0.03, 24, r + 0.014);
    tube(g, slot, r - 0.004, 0.004, 0, y, f.barrelEnd - 0.0005, 24, r - 0.004, true);
    disc(g, slot, r - 0.004, 0, y, back + 0.0005, false, 24);
    // Front cover with the missile's seeker dome showing through.
    disc(g, black, r - 0.004, 0, y, f.barrelEnd + 0.006, false, 24);
    const dome = new Mesh(new CylinderGeometry(0.018, 0.03, 0.02, 16), scopeLens);
    dome.rotation.x = Math.PI / 2;
    dome.position.set(0, y, f.barrelEnd - 0.004);
    g.add(dome);
    // Stencil bands, carry handles and the sling.
    for (const z of [f.barrelEnd + 0.12, back - 0.12]) tube(g, gold, r + 0.0015, 0.016, 0, y, z, 24);
    for (let z = -0.42; z < 0.3; z += 0.09) tube(g, p.furniture, r + 0.002, 0.006, 0, y, z, 24);
    // Shock-absorbing bumpers on both ends: fat octagonal rings, the front one larger.
    for (const [z, rr, d] of [[f.barrelEnd + 0.05, r + 0.03, 0.1], [back - 0.05, r + 0.022, 0.09]] as const) {
      section(g, rubber, polygon(8, rr), z - d / 2, z + d / 2, 0.012, [polygon(8, r - 0.004)]).position.y = y;
      for (let i = 0; i < 8; i++) {
        const a = Math.PI / 2 + Math.PI / 8 + (i / 8) * Math.PI * 2;
        box(g, p.furnitureDark, 0.01, 0.006, d * 0.7, Math.cos(a) * (rr * 0.93), y + Math.sin(a) * (rr * 0.93), z, 0, 0, a + Math.PI / 2);
      }
    }
    // The command launch unit clamped on the left: a deep box with the big day and
    // thermal lenses at the front, the eyepiece and its rubber cup at the back,
    // a grip handle down each side, and the lock lamp and switches.
    const cx = -r - 0.058;
    const cy = y + 0.01;
    section(g, p.furniture, rounded(0.08, 0.1, 0.012, cx, cy), -0.17, 0.08, 0.008);
    section(g, p.furnitureDark, rounded(0.084, 0.02, 0.006, cx, cy + 0.04), -0.165, 0.075, 0.004);
    for (const [ly, lr] of [[cy + 0.018, 0.022], [cy - 0.024, 0.016]] as const) {
      tube(g, black, lr + 0.006, 0.03, cx, ly, -0.18, 20);
      disc(g, scopeLens, lr, cx, ly, -0.196, false, 20);
    }
    tube(g, black, 0.013, 0.03, cx + 0.012, cy + 0.02, 0.095, 16);
    tube(g, rubber, 0.019, 0.026, cx + 0.012, cy + 0.02, 0.12, 18, 0.016);
    for (const gz of [-0.12, 0.03]) {
      box(g, black, 0.012, 0.012, 0.03, cx - 0.044, cy, gz);
      box(g, rubber, 0.016, 0.07, 0.02, cx - 0.05, cy - 0.04, gz, 0.15);
    }
    box(g, black, 0.03, 0.02, 0.12, -r - 0.012, y + 0.01, -0.04); // clamp to the tube
    box(g, laserLens, 0.006, 0.006, 0.004, cx - 0.041, cy + 0.03, -0.02); // lock lamp
    for (let i = 0; i < 3; i++) box(g, black, 0.005, 0.01, 0.012, cx - 0.041, cy + 0.006 - i * 0.016, -0.06 - i * 0.022); // switches
    // Rail on top for the sight, on a mount over the tube.
    box(g, black, 0.03, 0.02, 0.22, 0, y + r + 0.003, -0.04);
    rail(g, black, 0.067, -0.15, 0.07);
    box(g, black, 0.022, 0.012, 0.03, 0, y + r + 0.004, f.guardFront + 0.025); // front sight riser
    // Shoulder rest and cheek pad at the back.
    box(g, rubber, 0.05, 0.03, 0.16, 0, y - r - 0.01, 0.3);
    box(g, rubber, 0.03, 0.03, 0.12, -r + 0.004, y + 0.032, 0.25);
    // Grip housing under the tube, the trigger group bolted to it.
    box(g, black, 0.04, 0.05, 0.16, 0, -0.035, 0.03);
    for (const s of [-1, 1]) box(g, slot, 0.002, 0.03, 0.13, s * 0.0205, -0.035, 0.03);
    // Sling swivels and a strap.
    for (const z of [-0.6, 0.33]) tube(g, black, 0.006, 0.014, -r - 0.004, y - 0.02, z, 8);
    span(g, p.furnitureDark, 0.004, 0.024, -r - 0.008, y - 0.03, -0.6, 0.33);
    // Backblast warning plate at the rear.
    box(g, gold, 0.002, 0.03, 0.06, r + 0.0015, y, 0.33);
  },
  sniper(g, p, f) {
    const black = p.metal;
    // A round action: the receiver tube, its recoil lug, a scope base with a cant built in.
    tube(g, black, 0.022, 0.27, 0, 0.034, -0.035, 28);
    tube(g, black, 0.0245, 0.012, 0, 0.034, -0.168, 28); // recoil lug ring
    profile(g, black, [[-0.175, 0.052], [0.092, 0.052], [0.092, 0.061], [-0.175, 0.063]], 0.026, 0, 0.002);
    rail(g, black, 0.067, -0.17, 0.09);
    // Aluminium chassis the action beds into: flat sides, a deep magwell, a vee where the forend starts.
    profile(g, p.furniture, [
      [-0.205, 0.022], [0.1, 0.022], [0.1, -0.006], ['q', 0.096, -0.026, 0.078, -0.03], [-0.004, -0.03], [-0.004, -0.07], ['q', -0.006, -0.08, -0.016, -0.082],
      [-0.096, -0.082], ['q', -0.106, -0.08, -0.106, -0.07], [-0.106, -0.03], [-0.17, -0.03], ['q', -0.2, -0.02, -0.205, 0.0],
    ], 0.054, 0, 0.004);
    for (const sx of [-1, 1]) profile(g, p.furnitureDark, [[-0.18, 0.012], [0.08, 0.012], [0.08, -0.02], [-0.16, -0.02]], 0.002, sx * 0.0272, 0.0006); // milled side flats
    box(g, slot, 0.004, 0.018, 0.075, 0.0225, 0.036, -0.012); // ejection port
    box(g, brass, 0.003, 0.012, 0.05, 0.0222, 0.036, -0.012); // the round in the action
    // Bolt: the body showing behind the port, the handle swept down, and a fat tactical knob.
    tube(g, opticGrey, 0.0175, 0.05, 0, 0.034, 0.065, 20);
    const handle = tube(g, black, 0.0055, 0.05, 0.034, 0.024, 0.075, 12);
    handle.rotation.set(0, 0, Math.PI / 2 - 0.55);
    const knob = tube(g, black, 0.011, 0.024, 0.06, 0.008, 0.078, 16, 0.0095);
    knob.rotation.set(0, 0, Math.PI / 2 - 0.55);
    for (let i = 0; i < 4; i++) box(g, slot, 0.002, 0.024, 0.003, 0.06 + Math.cos(i) * 0.002, 0.008, 0.07 + i * 0.005, 0, 0, Math.PI / 2 - 0.55); // grip grooves
    tube(g, black, 0.016, 0.03, 0, 0.034, 0.105, 20, 0.014); // bolt shroud
    tube(g, opticGrey, 0.005, 0.012, 0, 0.034, 0.124, 10); // cocking indicator
    mlokGuard(g, p, -0.205, f.guardFront);
    // Heavy barrel: thick at the chamber, tapering to the muzzle, with six flutes cut along it.
    const len = f.guardFront - f.barrelEnd;
    tube(g, black, 0.0125, len, 0, 0.03, (f.guardFront + f.barrelEnd) / 2, 24, 0.0145);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      box(g, slot, 0.0035, 0.0018, len * 0.78, Math.cos(a) * 0.0128, 0.03 + Math.sin(a) * 0.0128, f.guardFront - len * 0.46, 0, 0, a + Math.PI / 2);
    }
    tube(g, black, 0.0165, 0.016, 0, 0.03, f.guardFront - 0.012, 20); // barrel nut
    bipod(g, p, f.guardFront);
    pickStock(g, p, () => chassisStock(g, p));
  },
};

/** Where the left hand holds on (model space): round the foregrip, or the handguard with no grip. */
export function leftGrip(l: Loadout, out = new Vector3()): Vector3 {
  const hz = FRAMES[l.gun].hand;
  const under = l.gun === 'launcher' ? -0.04 : l.gun === 'shotgun' ? -0.01 : l.gun === 'lmg' ? -0.008 : 0;
  if (l.grip === 'vertical') return out.set(-0.004, -0.045 + under, hz);
  if (l.grip === 'angled') return out.set(-0.004, -0.03 + under, hz + 0.04);
  return out.set(-0.01, -0.012 + under, hz - 0.02);
}

/** Where the right hand holds the pistol grip (model space), finger by the trigger. */
export const RIGHT_GRIP = new Vector3(0.002, -0.07, 0.078);

/**
 * Build the gun as set up in `l`. `hands`: add gloved hands and sleeves for
 * the first-person view (the left hand as its own group, to move for reloads).
 */
export function buildRifle(l: Loadout, hands = false): RifleParts {
  const g = new Group();
  const p = paintFor(l.finish);
  const black = p.metal;
  const f = frameFor(l);
  const sightY = OPTICS[l.optic].y;
  [reticle, reticleGlow] = RETICLE_MATS[l.reticle];
  stockPick = l.gun === 'launcher' ? 'std' : l.stock;

  BODIES[l.gun](g, p, f);
  fireControls(g, p, l.gun === 'smg');
  if (l.gun !== 'launcher') muzzleDevice(g, l, p, f.barrelEnd);
  const muzzle = point(g, ...muzzleAt(l));

  const mag = magazine(l, p);
  const magRest = new Vector3(...f.magRest);
  mag.position.copy(magRest);
  g.add(mag);

  // The sight.
  const front = f.guardFront + 0.025;
  if (l.optic === 'holo') holoSight(g, sightY);
  else if (l.optic === 'reddot') redDot(g, sightY);
  else if (l.optic === 'acog') scope(g, sightY, false);
  else if (l.optic === 'sniper') scope(g, sightY, true);
  if (l.optic === 'irons') irons(g, sightY, front);
  else {
    // Backup irons folded flat.
    box(g, black, 0.02, 0.012, 0.032, 0, 0.078, 0.085);
    box(g, black, 0.018, 0.012, 0.03, 0, 0.074, front);
  }
  const sight = point(g, 0, sightY, -0.035);

  // Laser unit on the left side rail; a weapon light on the right side.
  const lz = f.guardFront + lightBack(l);
  const side = sideMount(l);
  const lx = -side;
  if (l.gun === 'carbine') {
    // Aiming laser unit on the top rail at the front: a squat box on its rail clamp,
    // lens windows in the front face, a pressure-switch socket and adjuster turrets.
    const pz = f.guardFront + 0.026 + 0.04;
    box(g, black, 0.03, 0.008, 0.05, 0, 0.0715, pz); // clamp
    for (const sx of [-1, 1]) box(g, black, 0.004, 0.012, 0.014, sx * 0.016, 0.07, pz + 0.01); // clamp jaws
    box(g, p.furniture, 0.04, 0.028, 0.08, 0, 0.088, pz);
    box(g, p.furnitureDark, 0.042, 0.006, 0.05, 0, 0.1, pz + 0.006); // ribbed top
    for (let i = 0; i < 5; i++) box(g, slot, 0.043, 0.0015, 0.003, 0, 0.1035, pz - 0.014 + i * 0.008);
    box(g, slot, 0.034, 0.02, 0.002, 0, 0.087, pz - 0.0405); // front window bezel
    disc(g, LASER_LENS[l.laser] ?? slot, 0.0042, -0.007, 0.087, pz - 0.0416, false, 12);
    disc(g, scopeLens, 0.0055, 0.008, 0.087, pz - 0.0416, false, 14); // IR illuminator
    for (const [x, z] of [[0.021, pz - 0.01], [0.021, pz + 0.014]] as const) tube(g, black, 0.004, 0.005, x, 0.092, z, 10).rotation.set(0, 0, Math.PI / 2); // windage / elevation
    box(g, p.furnitureDark, 0.012, 0.012, 0.012, -0.021, 0.084, pz + 0.03); // switch socket
  } else {
  box(g, black, 0.012, 0.02, 0.03, lx + 0.015, 0.03, lz - 0.01); // side-rail mount
  box(g, p.furniture, 0.03, 0.036, 0.078, lx, 0.03, lz);
  box(g, p.furnitureDark, 0.004, 0.026, 0.05, lx - 0.0155, 0.03, lz); // switch panel
  box(g, p.furnitureDark, 0.032, 0.004, 0.06, lx, 0.0495, lz); // top cap
  disc(g, LASER_LENS[l.laser] ?? slot, 0.004, ...laserAt(l).slice(0, 2) as [number, number], lz - 0.0395, false, 10);
  box(g, slot, 0.008, 0.008, 0.002, lx - 0.004, 0.02, lz - 0.0395); // IR aperture
  }
  const laser = point(g, ...laserAt(l));
  const torch = TORCHES[l.torch];
  if (torch.head > 0) {
    const hr = torch.head;
    box(g, black, 0.012, 0.02, 0.03, side - 0.015, 0.03, lz - 0.01);
    tube(g, black, 0.012, 0.11, side, 0.03, lz - 0.01);
    tube(g, black, hr, 0.022 + (hr - 0.016) * 2, side, 0.03, lz - 0.075);
    box(g, p.furnitureDark, 0.008, 0.01, 0.018, side, 0.044, lz + 0.03); // tail switch
    disc(g, lens, hr - 0.003, side, 0.03, lz - 0.0865 - (hr - 0.016) * 2, false, 16);
  }

  // Foregrip.
  const hz = f.hand;
  const under = l.gun === 'launcher' ? -0.04 : l.gun === 'shotgun' ? -0.01 : l.gun === 'lmg' ? -0.008 : 0;
  const handRest = leftGrip(l);
  if (l.grip === 'vertical') {
    // Tapered vertical grip with finger scallops, on a rail clamp.
    box(g, p.metal, 0.03, 0.012, 0.04, 0, 0.0 + under, hz);
    profile(g, p.furniture, [[hz - 0.018, -0.004 + under], [hz + 0.018, -0.004 + under], [hz + 0.016, -0.072 + under], ['q', hz + 0.015, -0.078 + under, hz + 0.008, -0.078 + under],
      [hz - 0.01, -0.078 + under], ['q', hz - 0.016, -0.077 + under, hz - 0.016, -0.07 + under], ['q', hz - 0.022, -0.06 + under, hz - 0.015, -0.05 + under],
      ['q', hz - 0.022, -0.04 + under, hz - 0.016, -0.03 + under], ['q', hz - 0.022, -0.018 + under, hz - 0.018, -0.004 + under]], 0.028, 0, 0.009);
    profile(g, p.furnitureDark, [[hz - 0.012, -0.071 + under], [hz + 0.011, -0.071 + under], [hz + 0.012, -0.081 + under], [hz - 0.012, -0.081 + under]], 0.03, 0, 0.003);
  } else if (l.grip === 'angled') {
    box(g, p.furniture, 0.026, 0.03, 0.09, 0, -0.008 + under, hz + 0.03, -0.5);
    box(g, p.furnitureDark, 0.028, 0.006, 0.05, 0, -0.022 + under, hz + 0.05, -0.5);
  }

  const port = point(g, ...portOf(l));

  let leftHand: Group | null = null;
  if (hands) {
    rightHand(g);
    leftHand = leftHandGroup();
    leftHand.position.copy(handRest);
    g.add(leftHand);
  }

  g.traverse((o) => {
    if (o instanceof Mesh) o.receiveShadow = !hands;
  });
  return { group: g, muzzle, port, laser, sight, mag, leftHand, handRest, magRest };
}

/** Free a rifle's geometries (the materials are shared). */
export function disposeRifle(r: { group: Object3D }): void {
  r.group.traverse((o) => {
    if (o instanceof Mesh) (o.geometry as BufferGeometry).dispose();
  });
}

/** Strip a geometry down to what every piece shares (position, normal, uv), unindexed, so pieces merge. */
function mergeable(g: BufferGeometry): BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g;
  for (const name of Object.keys(out.attributes)) if (!['position', 'normal', 'uv'].includes(name)) out.deleteAttribute(name);
  return out;
}

/**
 * Merge every mesh under `root` (but not under any of `skip`) into one mesh
 * per material, keeping their places relative to `root`. Turns the rifle's
 * hundred-odd boxes into a dozen draw calls. `drop`: leave out meshes in
 * these materials altogether.
 */
export function mergeByMaterial(root: Object3D, skip: Object3D[] = [], drop: Material[] = []): void {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const byMat = new Map<Material, BufferGeometry[]>();
  const old: Mesh[] = [];
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    for (let a: Object3D | null = o; a && a !== root; a = a.parent) if (skip.includes(a)) return;
    old.push(o);
    if (drop.includes(o.material as Material)) return;
    const geo = mergeable((o.geometry as BufferGeometry).clone().applyMatrix4(o.matrixWorld.clone().premultiply(inv)));
    const list = byMat.get(o.material as Material) ?? [];
    list.push(geo);
    byMat.set(o.material as Material, list);
  });
  for (const m of old) {
    m.removeFromParent();
    (m.geometry as BufferGeometry).dispose();
  }
  for (const [material, geos] of byMat) {
    const m = new Mesh(mergeGeometries(geos)!, material);
    m.castShadow = true;
    root.add(m);
  }
}

/** The first-person rifle: merged for speed, with the magazine and left hand left separate to animate. */
export function viewRifle(l: Loadout): RifleParts {
  const r = buildRifle(l, true);
  const skip = [r.mag, ...(r.leftHand ? [r.leftHand] : [])];
  mergeByMaterial(r.group, skip);
  mergeByMaterial(r.mag);
  if (r.leftHand) mergeByMaterial(r.leftHand);
  r.group.traverse((o) => (o.frustumCulled = false));
  return r;
}

/** A third-person rifle and its points (model space). */
export interface RifleBody {
  group: Group;
  muzzle: Vector3;
  port: Vector3;
  laser: Vector3;
}

const baked = new Map<string, Group>();

/**
 * The rifle for the third-person body and other players' pilots: the same
 * model with each material's pieces merged into one mesh (a handful of draw
 * calls instead of a hundred), without the reticle and glass. The geometry
 * is shared by every copy of the same set-up.
 */
export function bakedRifle(l: Loadout): RifleBody {
  const key = loadoutKey(l);
  let src = baked.get(key);
  if (!src) {
    src = buildRifle(l, false).group;
    mergeByMaterial(src, [], [...Object.values(RETICLE_MATS).flat(), glass, whiteDot]);
    const pieces = src.children.filter((c): c is Mesh => c instanceof Mesh).map((c) => {
      const p = new Geometry();
      p.setAttribute('position', c.geometry.getAttribute('position'));
      return p;
    });
    const shadow = new Mesh(mergeGeometries(pieces), new MeshBasicMaterial());
    shadow.userData.shadow = true;
    src.add(shadow);
    baked.set(key, src);
  }
  const g = new Group();
  for (const c of src.children) {
    if (!(c instanceof Mesh)) continue;
    const m = new Mesh(c.geometry, c.material);
    // One plain copy of the whole gun casts the shadow, rather than each material's piece of it.
    if (c.userData.shadow) {
      m.castShadow = true;
      m.layers.set(SHADOW_LAYER);
    }
    g.add(m);
  }
  return { group: g, muzzle: new Vector3(...muzzleAt(l)), port: new Vector3(...portOf(l)), laser: new Vector3(...laserAt(l)) };
}

/** Magazine size for a set-up. */
export const magRounds = roundsIn;
