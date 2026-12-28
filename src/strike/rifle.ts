import {
  BoxGeometry,
  CapsuleGeometry,
  LatheGeometry,
  Float32BufferAttribute,
  Vector2,
  BufferAttribute,
  ShaderChunk,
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
import { ExtrudeGeometry, Matrix4, Path, Shape } from 'three';
import { GRAIN, bakeShade, smooth, unshaded } from './gunShade';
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
  /** Barrels, bolts, pins and muzzle devices: darker and smoother than the anodised receiver, whatever the finish. */
  steel: MeshStandardMaterial;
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
      metal: new MeshStandardMaterial({ color: new Color(f.metal).lerp(new Color(0x5a5a5c), 0.03), metalness: 0.7, roughness: 0.4 }),
      steel: new MeshStandardMaterial({ color: 0x34363a, metalness: 0.88, roughness: 0.3 }),
      guard: new MeshStandardMaterial({ color: f.guard, metalness: 0.6, roughness: 0.42 }),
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
  m.envMapIntensity = envLevel * (m === gunSkin ? 1 : envShare(m));
  m.needsUpdate = true;
}

/**
 * Surface finish in the shader, so it needs no UVs: a fine bead-blast grain
 * (metal) or stipple (polymer, rubber, gloves) as a bump, tool marks and
 * handling in the sheen, tight edges worn where hands and kit rub, and the
 * shading baked into gaps (strike/gunShade.ts). Looked up from one small
 * block of grain, so it costs a few texture reads.
 */
const SURFACE_GLSL = `
varying vec3 vObjPos; varying float vOcc;
uniform highp sampler3D uGrain;
vec3 sBump(vec3 pos, vec3 n, float h, float fd) {
  vec3 sx = dFdx(pos); vec3 sy = dFdy(pos);
  vec3 r1 = cross(sy, n); vec3 r2 = cross(n, sx);
  float det = dot(sx, r1) * fd;
  vec3 grad = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  return normalize(abs(det) * n - grad);
}
float sSoft(vec3 n) {
  return 0.97 + dot(n, vec3(0.085, 0.465, 0.464)) + max(n.z, 0.0) * n.y * (n.y > 0.0 ? 1.58 : 0.7);
}
`;
function surface(m: MeshStandardMaterial): void {
  if (m.transparent || m.metalness === 0 && m.roughness >= 1) return;
  const one = m === gunSkin;
  const METAL = one ? 'vSurf.x' : m.metalness > 0.3 ? '1.0' : '0.0';
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uGrain = GRAIN;
    sh.vertexShader = `attribute float occ; varying float vOcc; varying vec3 vObjPos;
      ${one ? 'attribute vec4 gCol; attribute vec4 gSurf; flat varying vec3 vCol; flat varying vec4 vSurf;' : ''}
      ` + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vObjPos = position; vOcc = occ; ${one ? 'vCol = gCol.rgb * gCol.rgb; vSurf = gSurf;' : ''}`);
    sh.fragmentShader = SURFACE_GLSL + (one ? 'flat varying vec3 vCol; flat varying vec4 vSurf;\n' : '') + sh.fragmentShader
      .replace('#include <envmap_physical_pars_fragment>', one ? ShaderChunk.envmap_physical_pars_fragment.replaceAll('* envMapIntensity', '* envMapIntensity * vSurf.w') : '#include <envmap_physical_pars_fragment>')
      // The soft light from all round, worked out from which way the surface faces: measured from the studio's own,
      // near enough the same to look at, and it saves a costly look-up for every pixel of the gun.
      .replace('#include <lights_fragment_maps>', ShaderChunk.lights_fragment_maps.replace('getIBLIrradiance( geometryNormal )', `PI * envMapIntensity ${one ? '* vSurf.w ' : ''}* sSoft(inverseTransformDirection(geometryNormal, viewMatrix))`))
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${one ? 'diffuseColor.rgb = vCol;' : ''}
        float sM = ${METAL};
        float sPx = length(fwidth(vObjPos));
        // Fine grain, and the blotches of handling, drawn out along metal the way it's machined: one look-up, on
        // tilted axes so its repeat never lines up with the gun.
        vec2 sTex = texture(uGrain, vec3(vObjPos.x + vObjPos.z * 0.31, vObjPos.y - vObjPos.z * 0.23, vObjPos.z * mix(1.0, 0.45, sM) + vObjPos.y * 0.27) * 24.0).rg;
        float sFine = sTex.r, sMot = sTex.g;
        // How tightly the surface bends here (1 / its radius): small edges, not barrels.
        float sEdge = smoothstep(170.0, 430.0, length(fwidth(vNormal)) / max(sPx, 1e-5)) * smoothstep(0.0022, 0.0006, sPx);
        sEdge *= smoothstep(0.4, 0.62, sMot + (sFine - 0.5) * 0.35) * (1.0 - vOcc);
        diffuseColor.rgb *= 0.9 + 0.2 * sMot;
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb * 1.35 + 0.012, max(diffuseColor.rgb * 1.6, vec3(0.24, 0.24, 0.245)), sM), sEdge * mix(0.6, 0.5, sM));
        diffuseColor.rgb *= 1.0 - 0.62 * vOcc;`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = ${one ? 'vSurf.z' : 'roughness'};
        roughnessFactor = clamp(roughnessFactor * (0.8 + 0.42 * sMot) - sEdge * 0.14 + vOcc * 0.2, 0.08, 1.0);`)
      .replace('#include <metalnessmap_fragment>', `float metalnessFactor = ${one ? 'vSurf.y' : 'metalness'};`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = sBump(-vViewPosition, normal, sFine * mix(0.00016, 0.00002, sM), faceDirection);`)
      .replace('#include <aomap_fragment>', `float sOpen = 1.0 - 0.85 * vOcc;
        reflectedLight.indirectDiffuse *= sOpen; reflectedLight.indirectSpecular *= sOpen * sOpen; reflectedLight.directSpecular *= sOpen;`);
  };
  m.customProgramCacheKey = () => `gunsurf${one ? 'one' : METAL}`;
}

/** How strongly a surface picks up its surroundings. */
const envShare = (m: MeshStandardMaterial): number => (m.metalness > 0.3 ? 0.85 : 0.45) * ((m.userData.envScale as number | undefined) ?? 1);

/**
 * The one material a finished gun is drawn with: each piece's own colour,
 * metal, roughness and reflections are written into its corners (`inOneSkin`),
 * so the whole gun is one draw instead of a dozen or more.
 */
const gunSkin = new MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.5 });

/** Whether pieces in `m` can go into the one skin: solid and lit, and never recoloured (sleeves are). */
const skinnable = (m: Material): m is MeshStandardMaterial => m instanceof MeshStandardMaterial && m !== gunSkin && !m.transparent && m.side !== DoubleSide && litMaterials.has(m) && m !== sleeve && m !== sleeveDark;

/** Write `m`'s look into `geo`'s corners, for the one skin. */
function inOneSkin(geo: BufferGeometry, m: MeshStandardMaterial): BufferGeometry {
  const n = geo.getAttribute('position').count;
  const b = (v: number): number => Math.round(255 * Math.min(1, Math.max(0, v)));
  const look = [b(Math.sqrt(m.color.r)), b(Math.sqrt(m.color.g)), b(Math.sqrt(m.color.b)), 0];
  const surf = [m.metalness > 0.3 ? 255 : 0, b(m.metalness), b(m.roughness), b(envShare(m))];
  const col = new Uint8Array(n * 4), srf = new Uint8Array(n * 4);
  for (let i = 0; i < n * 4; i++) { col[i] = look[i & 3]!; srf[i] = surf[i & 3]!; }
  geo.setAttribute('gCol', new BufferAttribute(col, 4, true));
  geo.setAttribute('gSurf', new BufferAttribute(srf, 4, true));
  return geo;
}

/** Give the guns their reflections (`level` 1 by day, low at night). */
export function setGunEnvironment(tex: Texture | null, level: number): void {
  envMap = tex;
  envLevel = level;
  for (const m of litMaterials) lit(m);
}

const rubber = new MeshStandardMaterial({ color: 0x121212, metalness: 0, roughness: 0.95 });
/** Copper-jacketed bullets. */
const warnPaint = new MeshStandardMaterial({ color: 0xb08a1e, metalness: 0, roughness: 0.6 });
const copper = new MeshStandardMaterial({ color: 0x9a5b38, metalness: 0.75, roughness: 0.32 });
const brass = new MeshStandardMaterial({ color: 0xc9a24a, metalness: 0.6, roughness: 0.3 });
const gold = new MeshStandardMaterial({ color: 0xc19a3e, metalness: 0.6, roughness: 0.3 });
/** Bare worked steel: bolt carriers, triggers, pins. */
const bright = new MeshStandardMaterial({ color: 0x8b8e92, metalness: 0.9, roughness: 0.3 });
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
/** Engraved, paint-filled marks. */
const whiteInk = new MeshBasicMaterial({ color: 0x9a9c9e });
const redDotPaint = new MeshBasicMaterial({ color: 0x8a1512 });
for (const m of [rubber, bright, warnPaint, copper, brass, gold, slot, can, optic, opticInner, opticGrey, glass, scopeLens, glove, gloveDark, gloveArmour, glovePalm, sleeve, sleeveDark, watch, gunSkin]) lit(m);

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
/** The carbine's laser sits up on the rail, unless you're looking along the rail through iron sights. */
const topLaser = (l: Loadout): boolean => l.gun === 'carbine' && l.optic !== 'irons';
/** The laser emitter, on the left of the handguard near its front (clear of the sight picture). */
export function laserAt(l: Loadout): [number, number, number] {
  if (topLaser(l)) return [-0.007, 0.087, FRAMES.carbine.guardFront + 0.026];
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
  if (small < 0.0045 || !fine) return new BoxGeometry(w, h, d).toNonIndexed();
  const r = Math.min(0.0035, small * 0.2);
  const half = [w / 2, h / 2, d / 2] as const;
  const pos: number[] = [];
  // Corner (sx, sy, sz) as seen on the face across axis `a`: pulled in by the chamfer on the other two.
  const at = (a: number, sg: readonly [number, number, number]): number[] => half.map((v, i) => sg[i as 0 | 1 | 2] * (i === a ? v : v - r));
  const tri = (a: number[], b: number[], c: number[]): void => {
    // Outward by construction: flip where it isn't.
    const n = [(b[1]! - a[1]!) * (c[2]! - a[2]!) - (b[2]! - a[2]!) * (c[1]! - a[1]!), (b[2]! - a[2]!) * (c[0]! - a[0]!) - (b[0]! - a[0]!) * (c[2]! - a[2]!), (b[0]! - a[0]!) * (c[1]! - a[1]!) - (b[1]! - a[1]!) * (c[0]! - a[0]!)];
    if (n[0]! * a[0]! + n[1]! * a[1]! + n[2]! * a[2]! < 0) pos.push(...a, ...c, ...b);
    else pos.push(...a, ...b, ...c);
  };
  const quad = (a: number[], b: number[], c: number[], e: number[]): void => { tri(a, b, c); tri(a, c, e); };
  for (let a = 0; a < 3; a++) {
    const u = (a + 1) % 3, v2 = (a + 2) % 3;
    const sg = (sa: number, su: number, sv: number): [number, number, number] => { const o: [number, number, number] = [0, 0, 0]; o[a as 0 | 1 | 2] = sa; o[u as 0 | 1 | 2] = su; o[v2 as 0 | 1 | 2] = sv; return o; };
    for (const sa of [-1, 1]) {
      quad(at(a, sg(sa, -1, -1)), at(a, sg(sa, 1, -1)), at(a, sg(sa, 1, 1)), at(a, sg(sa, -1, 1)));
      for (const su of [-1, 1]) quad(at(a, sg(sa, su, -1)), at(a, sg(sa, su, 1)), at(u, sg(sa, su, 1)), at(u, sg(sa, su, -1)));
    }
  }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) tri(at(0, [x, y, z]), at(1, [x, y, z]), at(2, [x, y, z]));
  const g = new Geometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  return smooth(g, 1.1);
}

/** Building the close-up model (in your hands, in the Armoury), or the plainer one seen in other people's (false). */
let fine = true;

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
  const b = fine || bevel > 0.0022 ? Math.min(bevel, w * 0.3) : 0;
  if (!fine && w < 0.0045) holes = [];
  const geo = new ExtrudeGeometry(shape, { depth: Math.max(0.0005, w - 2 * b), bevelEnabled: b > 0, bevelThickness: b, bevelSize: b * 0.9, bevelSegments: !fine ? 1 : b > 0.005 ? 3 : b > 0.0022 ? 2 : 1, curveSegments: !fine ? 2 : holes.length ? 2 : 5 });
  geo.applyMatrix4(SWAP);
  geo.translate(x + (w - 2 * b) / 2, 0, 0);
  const m = new Mesh(smooth(geo), mat);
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
  const b = fine ? Math.min(bevel, len * 0.3) : 0;
  const geo = new ExtrudeGeometry(shape, { depth: Math.max(0.0005, len - 2 * b), bevelEnabled: b > 0, bevelThickness: b, bevelSize: b * 0.8, bevelSegments: b > 0.0022 ? 2 : 1, curveSegments: fine ? 4 : 2 });
  geo.translate(0, 0, Math.min(z0, z1) + b);
  const m = new Mesh(smooth(geo), mat);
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

/** A turned rod standing up Y, its ends chamfered as they come off a lathe (`top` / `bottom` radius). */
function rod(top: number, bottom: number, len: number, sides: number): BufferGeometry {
  if (!fine) return new CylinderGeometry(top, bottom, len, Math.max(top, bottom) > 0.02 ? 12 : 7);
  const c = Math.min(0.0012, Math.min(top, bottom) * 0.16, len * 0.22), h = len / 2;
  const pts = [[0, -h], [bottom - c, -h], [bottom, -h + c], [top, h - c], [top - c, h], [0, h]].map(([x, y]) => new Vector2(x, y));
  return smooth(new LatheGeometry(pts, sides), 0.6);
}

/** A cylinder lying along Z. */
function tube(g: Object3D, mat: Material, r: number, len: number, x: number, y: number, z: number, sides = 14, r2 = r, open = false): Mesh {
  const m = new Mesh(open || Math.min(r, r2) < 0.0025 ? new CylinderGeometry(r, r2, len, sides, 1, open) : rod(r, r2, len, Math.max(sides, r > 0.012 ? 28 : r > 0.006 ? 20 : 12)), mat);
  m.rotation.x = Math.PI / 2;
  m.position.set(x, y, z);
  m.castShadow = true;
  g.add(m);
  return m;
}

/** A turned part along Z about (`x`, `y`): `pts` are [z, radius] from front to back. Bells, brakes, stepped barrels. */
function turned(g: Object3D, mat: Material, pts: [number, number][], x: number, y: number, sides = 32): Mesh {
  sides = fine ? Math.min(sides, 32) : 8;
  const m = new Mesh(smooth(new LatheGeometry(pts.map(([z, r]) => new Vector2(Math.max(0, r), z)), sides), 0.6), mat);
  m.rotation.x = Math.PI / 2;
  m.position.set(x, y, 0);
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

/** A length of Picatinny rail along Z: a spine, with a dovetailed tooth every 10 mm and daylight between them. */
function rail(g: Object3D, mat: Material, y: number, z0: number, z1: number): void {
  const len = z1 - z0;
  box(g, mat, 0.0165, 0.0075, len, 0, y - 0.002, (z0 + z1) / 2);
  const tooth: ProfilePt[] = [[-0.0078, y - 0.0025], [0.0078, y - 0.0025], [0.0108, y + 0.0008], [0.0108, y + 0.0022], [0.0082, y + 0.0055], [-0.0082, y + 0.0055], [-0.0108, y + 0.0022], [-0.0108, y + 0.0008]];
  if (!fine) {
    for (let z = z0 + 0.008; z < z1; z += 0.021) box(g, mat, 0.0212, 0.006, 0.011, 0, y + 0.002, z);
    return;
  }
  const n = Math.max(1, Math.floor((len + 0.004) / 0.0105));
  const from = (z0 + z1) / 2 - ((n - 1) * 0.0105) / 2;
  for (let i = 0; i < n; i++) section(g, mat, tooth, from + i * 0.0105 - 0.0031, from + i * 0.0105 + 0.0031, 0.0005);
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
  // The hood: a one-piece shroud, its front edge raked back, open right through round the
  // big window, with cooling ribs down each side and its cross bolts.
  const hood = (h: number, w: number, r: number): ProfilePt[] => [[-w, 0.093], [w, 0.093], [w, h - r], ['q', w, h, w - r, h], [-w + r, h], ['q', -w, h, -w, h - r]];
  const inner = (): ProfilePt[] => [[-0.0258, 0.0985], [0.0258, 0.0985], [0.0258, top - 0.009], ['q', 0.0258, top - 0.004, 0.0205, top - 0.004], [-0.0205, top - 0.004], ['q', -0.0258, top - 0.004, -0.0258, top - 0.009]];
  section(g, optic, hood(top, 0.0315, 0.0085), -0.05, 0.007, 0.0022, [inner()]);
  for (const z of [-0.0405, -0.004]) section(g, optic, hood(top + 0.0014, 0.0328, 0.009), z - 0.004, z + 0.004, 0.0013, [inner()]);
  for (const sx of [-1, 1]) {
    profile(g, optic, [[-0.049, 0.093], [-0.049, top - 0.006], [-0.054, top - 0.006], [-0.078, 0.103], [-0.078, 0.093]], 0.0057, sx * 0.0286, 0.0018);
    for (let i = 0; i < 5; i++) box(g, optic, 0.0022, 0.0022, 0.022, sx * 0.0318, 0.106 + i * 0.0062, -0.022);
    for (const [z, yy] of [[-0.0405, 0.1005], [-0.004, 0.1005]] as const) disc(g, opticGrey, 0.0026, sx * 0.0331, yy, z, true, 14).rotation.set(0, (sx * Math.PI) / 2, 0);
  }
  box(g, optic, 0.053, 0.006, 0.008, 0, 0.0975, -0.074); // front sill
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
  profile(g, optic, [[-0.055, 0.084], [-0.005, 0.084], [-0.009, y - 0.0165], [-0.051, y - 0.0165]], 0.024, 0, 0.003, [rounded(0.02, 0.007, 0.0025, -0.03, 0.0925)]); // skeletonised riser
  // A turned body, open right through: lipped at both ends, waisted, its lens hood grooved.
  turned(g, optic, [[-0.063, 0.0152], [-0.0634, 0.018], [-0.0625, 0.019], [-0.052, 0.019], [-0.05, 0.0178], [-0.009, 0.0178], [-0.007, 0.0188], [0.0005, 0.0188], [0.0015, 0.0178], [0.0012, 0.0155], [-0.063, 0.0152]], 0, y, 40);
  for (const z of [-0.0595, -0.0565]) turned(g, optic, [[z, 0.0186], [z, 0.0197], [z + 0.0014, 0.0197], [z + 0.0014, 0.0186]], 0, y, 40);
  const dial = (cx: number, cy: number, rot: number, r: number): void => {
    const d = new Group();
    turned(d, optic, [[-0.003, 0], [-0.003, r + 0.0018], [0.0025, r + 0.0018], [0.0035, r], [0.0105, r], [0.0115, r - 0.001], [0.0115, 0]], 0, 0, 28);
    for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; box(d, optic, 0.0014, 0.0012, 0.0062, Math.cos(a) * r, Math.sin(a) * r, 0.0068, 0, 0, a); }
    box(d, opticGrey, r * 1.3, 0.0014, 0.0006, 0, 0, 0.0117);
    d.position.set(cx, cy, -0.03);
    d.rotation.set(rot ? 0 : -Math.PI / 2, rot, 0);
    g.add(d);
  };
  dial(0.0185, y, Math.PI / 2, 0.0078);
  dial(0, y + 0.0185, 0, 0.0068);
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
      for (const sx of [-1, 1]) {
        box(g, optic, 0.0065, 0.009, 0.0165, sx * (r + 0.0055), y, z); // the cap's clamping ears
        box(g, slot, 0.0068, 0.0009, 0.0168, sx * (r + 0.0056), y, z);
        for (const dz of [-0.005, 0.005]) tube(g, opticGrey, 0.0019, 0.0015, sx * (r + 0.006), y + 0.005, z + dz, 12).rotation.set(0, 0, 0);
      }
    }
  } else {
    clamp(g, optic, -0.05, 0.09);
    profile(g, optic, [[-0.095, 0.084], [-0.005, 0.084], [-0.012, y - r * 0.5], [-0.088, y - r * 0.5]], 0.034, 0, 0.004);
  }
  // Body turned in one: objective bell with its threaded lip, the flare, the tube, the
  // saddle for the turrets, then the magnification ring and the ocular.
  const ob = long ? 0.027 : 0.0225, back = front + len, f0 = front - (long ? 0.11 : 0.08);
  turned(g, optic, [
    [front - 0.058, ob - 0.0045], [f0 + 0.002, ob - 0.0028], [f0, ob - 0.002], [f0, ob], [f0 + 0.004, ob + 0.0008], [f0 + 0.007, ob + 0.0008], [f0 + 0.009, ob],
    [front - (long ? 0.05 : 0.046), ob], [front - (long ? 0.044 : 0.04), ob - 0.0007], [front - 0.006, r + 0.0012], [front + 0.004, r],
    [zc - 0.024, r], [zc - 0.02, r + 0.0022], [zc + 0.02, r + 0.0022], [zc + 0.024, r], [back - 0.024, r], [back - 0.022, r + 0.001], [back, r + 0.001],
    [back + 0.012, 0.0192], [back + 0.028, 0.0198], [back + 0.03, 0.0188], [back + 0.03, 0],
  ], 0, y, 44);
  disc(g, scopeLens, ob - 0.0042, 0, y, front - 0.0585, false, 32);
  // The power ring: ribbed for grip, with its throw lever.
  turned(g, optic, [[back - 0.022, r], [back - 0.022, r + 0.0028], [back - 0.02, r + 0.0034], [back - 0.007, r + 0.0034], [back - 0.005, r + 0.0028], [back - 0.005, r]], 0, y, 40);
  for (let i = 0; i < 22; i++) { const a = (i / 22) * Math.PI * 2; box(g, optic, 0.0016, 0.0018, 0.011, Math.cos(a) * (r + 0.0036), y + Math.sin(a) * (r + 0.0036), back - 0.0135, 0, 0, a); }
  profile(g, optic, [[back - 0.0165, 0.0], [back - 0.0105, 0.0], [back - 0.0115, 0.011], [back - 0.0155, 0.011]], 0.0045, 0, 0.0012).position.set(-(r + 0.001) * 0.8, y + (r + 0.001) * 0.6, 0);
  turned(g, rubber, [[back + 0.029, 0.017], [back + 0.029, 0.0212], [back + 0.032, 0.0218], [back + 0.05, 0.0218], [back + 0.0525, 0.0208], [back + 0.0525, 0.018], [back + 0.045, 0.0172]], 0, y, 40);
  disc(g, scopeLens, 0.0172, 0, y, back + 0.0445, true, 32);
  // Turrets: elevation on top, windage right, parallax left: stepped caps, fine knurling, a white index.
  const turret = (dx: number, dy: number, _rot: number, rr: number) => {
    const t = new Group();
    turned(t, optic, [[-0.004, 0], [-0.004, rr + 0.0035], [0.004, rr + 0.0035], [0.0052, rr + 0.0014], [0.007, rr + 0.0014], [0.0076, rr], [0.0188, rr], [0.0202, rr - 0.0014], [0.0202, 0]], 0, 0, 30);
    for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2; box(t, optic, 0.0013, 0.0013, 0.0085, Math.cos(a) * rr, Math.sin(a) * rr, 0.0142, 0, 0, a); }
    disc(t, opticGrey, rr * 0.45, 0, 0, 0.0204, true, 18);
    for (let i = 0; i < 9; i++) { const a = -0.9 + i * 0.225; box(t, whiteInk, 0.0003, 0.0005, i % 4 ? 0.0011 : 0.0019, Math.cos(a) * (rr + 0.0036), Math.sin(a) * (rr + 0.0036), 0.0018, 0, 0, a); }
    t.position.set(dx * (r + 0.001), y + dy * (r + 0.001), zc);
    t.rotation.set(dy ? -Math.PI / 2 : 0, dx ? (dx * Math.PI) / 2 : 0, 0);
    g.add(t);
  };
  turret(0, 1, 0, long ? 0.0112 : 0.009);
  turret(1, 0, Math.PI / 2, long ? 0.0105 : 0.0088);
  if (long) turret(-1, 0, Math.PI / 2, 0.009);
  else {
    // The prism scope's backup red dot on top, and its glowing fibre strip.
    box(g, optic, 0.022, 0.018, 0.03, 0, y + r + 0.008, zc - 0.03);
    box(g, reticleGlow, 0.004, 0.003, 0.05, 0, y + r + 0.002, zc + 0.04);
  }
}

/** A flip-up sight folded flat on the rail at `z`: its base, the leaf lying back, the hinge and its thumb wheel. */
function foldedIron(g: Group, mat: Material, z: number, dir: number): void {
  profile(g, mat, [[z - 0.013, 0.068], [z + 0.013, 0.068], [z + 0.013, 0.0755], [z + 0.009, 0.078], [z - 0.013, 0.078]], 0.0245, 0, 0.0014);
  profile(g, mat, [[z - 0.012, 0.0775], [z + 0.011, 0.0775], [z + 0.011, 0.0815], [z - 0.008, 0.083], [z - 0.012, 0.081]], 0.014, 0, 0.0014);
  for (const sx of [-1, 1]) box(g, mat, 0.0028, 0.0055, 0.02, sx * 0.0088, 0.0805, z);
  tube(g, opticGrey, 0.0026, 0.025, 0, 0.0785, z + dir * 0.0095, 12).rotation.set(0, 0, Math.PI / 2);
  tube(g, mat, 0.0052, 0.0035, 0.0138, 0.0735, z, 14).rotation.set(0, 0, Math.PI / 2);
}

/** Flip-up iron sights, raised: an aperture at the back and a post between wings at the front (at `front`). */
function irons(g: Group, y: number, front: number): void {
  for (const z of [0.085, front]) {
    profile(g, optic, [[z - 0.014, 0.068], [z + 0.014, 0.068], [z + 0.014, 0.0765], [z + 0.008, 0.08], [z - 0.008, 0.08], [z - 0.014, 0.0765]], 0.024, 0, 0.0014);
    tube(g, optic, 0.0052, 0.0035, 0.0135, 0.0735, z, 14).rotation.set(0, 0, Math.PI / 2);
  }
  for (const s of [-1, 1]) profile(g, optic, [[0.08, 0.078], [0.09, 0.078], [0.0885, y + 0.007], [0.0825, y + 0.007]], 0.0036, s * 0.0098, 0.001);
  const ring = new Mesh(new TorusGeometry(0.0068, 0.0014, 8, 28), optic);
  ring.position.set(0, y, 0.085);
  g.add(ring);
  box(g, optic, 0.004, y - 0.0855, 0.004, 0, (y + 0.0705) / 2, 0.085); // the aperture's stem
  for (const s of [-1, 1]) profile(g, optic, [[front - 0.006, 0.076], [front + 0.006, 0.076], [front + 0.004, y + 0.005], ['q', front + 0.002, y + 0.0085, front - 0.003, y + 0.008], [front - 0.004, y + 0.004]], 0.0028, s * 0.0084, 0.0009);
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

/** A straight steel box magazine, `w` wide and `d` front to back, `len` long, raked forward by `rake` (rad): pressed ribs down each side and a folded floor plate. */
function boxMag(mag: Group, p: Paint, w: number, d: number, len: number, rake: number): void {
  const k = Math.tan(rake), f = -d / 2, b = d / 2;
  const at = (z: number, y: number): [number, number] => [z + y * k, y];
  profile(mag, p.metal, [at(f, 0.03), at(b, 0.03), at(b, -len), at(f, -len)], w, 0, 0.003);
  for (const sx of [-1, 1]) {
    const x = sx * (w / 2);
    for (const z of [-0.24, 0.02, 0.28]) profile(mag, p.metal, [at(d * z - 0.0045, -0.012), at(d * z + 0.0045, -0.012), at(d * z + 0.0045, -len + 0.012), at(d * z - 0.0045, -len + 0.012)], 0.0026, x, 0.0011);
    for (let i = 0; i < 3; i++) disc(mag, slot, 0.0017, x + sx * 0.0003, -0.03 - i * Math.max(0.012, (len - 0.045) / 3), b - 0.008 - (0.03 + i * 0.02) * k, true, 12).rotation.set(0, (sx * Math.PI) / 2, 0); // round-count holes
  }
  profile(mag, p.metal, [at(f - 0.0035, -len + 0.006), at(b + 0.0035, -len + 0.006), at(b + 0.0035, -len - 0.004), at(f - 0.0035, -len - 0.004)], w + 0.0035, 0, 0.0018);
}

/** A curved magazine `w` wide and `d` front to back, `len` long, its bottom swept forward by `sweep`; raised ribs along each side below `from`, a spine down the back and a flared base. */
function curvedMag(mag: Group, p: Paint, w: number, d: number, len: number, sweep: number, from = 0.04): void {
  const fz = -d / 2, bz = d / 2;
  const lean = (y: number): number => { const t = Math.max(0, (-y - 0.03) / (len - 0.03)); return t * t * sweep; };
  /** The magazine's side between front inset `a` and back inset `b`, from `y0` down to `y1`. */
  const strip = (a: number, b: number, y0: number, y1: number): ProfilePt[] => {
    const n = Math.max(1, Math.round((y0 - y1) / 0.02)), pts: ProfilePt[] = [];
    for (let i = 0; i <= n; i++) { const y = y0 + ((y1 - y0) * i) / n; pts.push([fz + a - lean(y), y]); }
    for (let i = n; i >= 0; i--) { const y = y0 + ((y1 - y0) * i) / n; pts.push([bz - b - lean(y), y]); }
    return pts;
  };
  profile(mag, p.furniture, strip(0, 0, 0.03, -len), w, 0, Math.min(0.005, w * 0.2));
  const step = 0.0125;
  for (const sx of [-1, 1]) {
    const x = sx * (w / 2 + 0.0002);
    // Two long rails with short ribs between them, like the moulding that lets you grip it wet.
    profile(mag, p.furniture, strip(d * 0.14, d * 0.79, -from, -len + 0.014), 0.0022, x, 0.0007);
    profile(mag, p.furniture, strip(d * 0.79, d * 0.14, -from, -len + 0.014), 0.0022, x, 0.0007);
    for (let y = -from - 0.006; y > -len + 0.02; y -= step) profile(mag, p.furniture, strip(d * 0.24, d * 0.24, y, y - 0.0045), 0.002, x, 0.0007);
  }
  const L = lean(-len);
  profile(mag, p.furnitureDark, [[fz - L - 0.004, -len + 0.007], [bz - L + 0.005, -len + 0.009], [bz - L + 0.006, -len - 0.004], [bz - L + 0.002, -len - 0.008], [fz - L - 0.002, -len - 0.01], [fz - L - 0.006, -len - 0.005]], w + 0.006, 0, 0.0026);
  for (const sx of [-1, 1]) box(mag, slot, 0.001, 0.003, d * 0.5, sx * (w / 2 + 0.0031), -len - 0.0005, -L);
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
      else curvedMag(mag, p, 0.036, 0.078, 0.16 * (slotN ? 1.35 : 1), 0.05);
      break;
    case 'battle':
      if (l.mag === 'drum') drumMag(mag, p, 0.075);
      else boxMag(mag, p, 0.03, 0.075, 0.14 * (slotN ? 1.2 : 1), 0.12);
      break;
    case 'launcher':
      // The battery and coolant unit clipped under the tube: swapped with each reload.
      section(mag, p.metal, [[-0.017, -0.034], [0.017, -0.034], [0.025, -0.026], [0.025, 0.016], [0.019, 0.024], [-0.019, 0.024], [-0.025, 0.016], [-0.025, -0.026]], -0.05, 0.05, 0.003);
      for (const z of [-0.036, 0.036]) section(mag, p.furnitureDark, [[-0.018, -0.036], [0.018, -0.036], [0.027, -0.027], [0.027, 0.024], [-0.027, 0.024], [-0.027, -0.027]], z - 0.005, z + 0.005, 0.0016);
      turned(mag, p.steel, [[-0.082, 0], [-0.082, 0.009], [-0.079, 0.012], [-0.058, 0.012], [-0.056, 0.0145], [-0.05, 0.0145], [-0.05, 0]], 0, -0.008, 24); // coolant bottle's neck
      for (const sx of [-1, 1]) for (let i = 0; i < 5; i++) box(mag, slot, 0.0008, 0.022, 0.003, sx * 0.0252, -0.004, -0.018 + i * 0.009);
      box(mag, brass, 0.03, 0.006, 0.002, 0, -0.008, 0.0505); // contacts
      break;
    case 'sniper':
      boxMag(mag, p, 0.032, 0.085, 0.06 * grow * (slotN === 2 ? 1.3 : 1), 0.05);
      break;
    case 'lmg': {
      // A soft pouch of linked rounds in its frame, hung straight off the receiver, the belt coming out at the left.
      const h = 0.1 + 0.03 * slotN;
      profile(mag, p.metal, [[-0.05, 0.014], [0.05, 0.014], [0.056, 0.0], [0.056, -0.012], [-0.056, -0.012], [-0.056, 0.0]], 0.062, 0.004, 0.003); // hanger
      profile(mag, p.furniture, [[-0.06, -0.008], [0.06, -0.008], [0.064, -0.02], ['q', 0.066, -h * 0.6, 0.06, -h], ['q', 0.056, -h - 0.012, 0.044, -h - 0.012], [-0.044, -h - 0.012], ['q', -0.056, -h - 0.012, -0.06, -h], ['q', -0.066, -h * 0.6, -0.064, -0.02]], 0.082, 0, 0.011);
      box(mag, p.furnitureDark, 0.0845, 0.01, 0.129, 0, -0.024, 0); // binding round the top
      box(mag, p.furnitureDark, 0.0845, 0.007, 0.127, 0, -h + 0.008, 0);
      for (const sx of [-1, 1]) for (const z of [-0.032, 0.032]) {
        box(mag, p.furnitureDark, 0.0022, h * 0.86, 0.016, sx * 0.0412, -0.02 - h * 0.43, z); // webbing
        box(mag, p.steel, 0.0034, 0.012, 0.021, sx * 0.0424, -0.044, z); // buckle
      }
      break;
    }
    default:
      if (l.mag === 'drum') drumMag(mag, p, 0.07);
      else {
        // A curved polymer magazine: straight where it seats, sweeping forward below the
        // magwell, waffle-ribbed along its sides, a flared base plate and a round showing at the top.
        const k = l.mag === 'extended' ? 1.33 : 1;
        curvedMag(mag, p, 0.0265, 0.066, 0.2 * k, 0.044 * k, 0.05);
        for (const [dy, dx] of [[0.034, 0.004], [0.029, -0.0045]] as const) {
          turned(mag, brass, [[-0.012, 0.003], [-0.007, 0.0046], [0.024, 0.0049], [0.026, 0.0043], [0.028, 0.0049], [0.028, 0]], dx, dy, 14);
          turned(mag, copper, [[-0.029, 0], [-0.025, 0.0016], [-0.012, 0.0029]], dx, dy, 14);
        }
      }
  }
  return mag;
}

/** The muzzle device at the end of the barrel (`e`, model z). */
function muzzleDevice(g: Group, l: Loadout, p: Paint, e: number): void {
  const o = e + 0.65;
  if (l.muzzle === 'brake' && (l.gun === 'sniper' || l.gun === 'battle')) {
    // A big three-port brake for the full-power rifles: a flat-sided block cut right through, with its bore.
    const k = l.gun === 'sniper' ? 1 : 0.85, z0 = e + 0.012, z1 = z0 - 0.086 * k, hw = 0.0185 * k;
    const cuts: ProfilePt[][] = [];
    for (let i = 0; i < 3; i++) { const z = z0 - 0.03 * k - i * 0.0205 * k; cuts.push([[z, 0.03 - 0.0105 * k], [z - 0.0105 * k, 0.03 - 0.0105 * k], [z - 0.0145 * k, 0.03 + 0.0105 * k], [z - 0.004 * k, 0.03 + 0.0105 * k]]); }
    profile(g, p.steel, [[z0, 0.03 - 0.012 * k], [z0 - 0.012 * k, 0.03 - 0.016 * k], [z1 + 0.003, 0.03 - 0.016 * k], [z1, 0.03 - 0.013 * k], [z1, 0.03 + 0.013 * k], [z1 + 0.003, 0.03 + 0.016 * k], [z0 - 0.012 * k, 0.03 + 0.016 * k], [z0, 0.03 + 0.012 * k]], hw * 2, 0, 0.004, cuts);
    tube(g, slot, 0.0062, 0.07 * k, 0, 0.03, z0 - 0.047 * k, 16); // the bore, seen through the ports
    tube(g, p.steel, 0.0145 * k, 0.012, 0, 0.03, z0 + 0.004, 24); // lock nut
    disc(g, slot, 0.0068, 0, 0.03, z1 - 0.0003, false, 20);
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
    // A tubular can: knurled mount, a long matt body with a step, flutes round the back and a scalloped end cap.
    turned(g, can, [[-0.8285 + o, 0.0062], [-0.83 + o, 0.0075], [-0.83 + o, 0.0165], [-0.827 + o, 0.0192], [-0.665 + o, 0.0192], [-0.662 + o, 0.0205], [-0.634 + o, 0.0205], [-0.631 + o, 0.017], [-0.625 + o, 0.014], [-0.625 + o, 0]], 0, 0.03, 40);
    for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2; box(g, can, 0.0022, 0.0016, 0.022, Math.cos(a) * 0.0207, 0.03 + Math.sin(a) * 0.0207, -0.648 + o, 0, 0, a + Math.PI / 2); }
    for (const z of [-0.69, -0.812]) turned(g, slot, [[z + o, 0.0191], [z + o, 0.01945], [z + 0.0012 + o, 0.01945], [z + 0.0012 + o, 0.0191]], 0, 0.03, 40);
    disc(g, slot, 0.0066, 0, 0.03, -0.8292 + o, false, 20);
  } else if (l.muzzle === 'flash') {
    // A birdcage: a solid collar with six prongs standing round the bore, open between them.
    turned(g, p.steel, [[-0.664 + o, 0.006], [-0.664 + o, 0.0112], [-0.645 + o, 0.0112], [-0.643 + o, 0.0104], [-0.636 + o, 0.0104], [-0.636 + o, 0]], 0, 0.03, 28);
    for (let i = 0; i < 6; i++) {
      const a = ((i + 0.5) / 6) * Math.PI * 2;
      box(g, p.steel, 0.0062, 0.0034, 0.036, Math.cos(a) * 0.0095, 0.03 + Math.sin(a) * 0.0095, -0.68 + o, 0, 0, a + Math.PI / 2);
    }
    turned(g, p.steel, [[-0.703 + o, 0.0068], [-0.7035 + o, 0.0108], [-0.7 + o, 0.0112], [-0.697 + o, 0.0112], [-0.697 + o, 0.0068], [-0.703 + o, 0.0068]], 0, 0.03, 28);
    disc(g, slot, 0.0075, 0, 0.03, -0.666 + o, false, 16);
  } else {
    // A compensator: chambers cut right through side to side, ports on top against the climb.
    const z0 = -0.64 + o, z1 = -0.708 + o, cuts: ProfilePt[][] = [];
    for (let i = 0; i < 3; i++) cuts.push(rounded(0.0095, 0.0125, 0.003, z0 - 0.021 - i * 0.0155, 0.03));
    for (const sx of [-1, 1]) profile(g, p.steel, [[z0 - 0.004, 0.0195], [z1 + 0.002, 0.0195], [z1, 0.0215], [z1, 0.0385], [z1 + 0.002, 0.0405], [z0 - 0.004, 0.0405]], 0.0042, sx * 0.0093, 0.0018, cuts);
    const cap = (y: number, holes: boolean): void => plate(g, p.steel, z0 - 0.004, z1, 0, y, 0.016, 0.0042, Math.PI / 2, holes ? [0, 1, 2].map((i) => rounded(0.0045, 0.009, 0.002, z0 - 0.021 - i * 0.0155, 0)) : []);
    cap(0.0395, true);
    cap(0.0205, false);
    for (const z of [z0 - 0.0065, z0 - 0.0288, z0 - 0.0443, z1 + 0.0035]) turned(g, p.steel, [[z - 0.0025, 0.0044], [z - 0.0025, 0.0094], [z + 0.0025, 0.0094], [z + 0.0025, 0.0044], [z - 0.0025, 0.0044]], 0, 0.03, 24); // baffles
    tube(g, p.steel, 0.0112, 0.012, 0, 0.03, z0 + 0.001, 24); // crush washer and nut
    disc(g, slot, 0.0046, 0, 0.03, z1 + 0.0009, false, 16);
  }
}

/** Trigger guard, trigger, safety, controls and the pistol grip: the same on every gun (`open`: the SMG's body is its own guard). */
function fireControls(g: Group, p: Paint, open = false): void {
  const black = p.metal;
  // Trigger guard: one bent loop, flared at the front where it meets the magwell.
  if (!open)
    profile(g, black, [[-0.016, -0.03], [0.066, -0.03], [0.066, -0.05], ['q', 0.065, -0.063, 0.05, -0.063], [-0.002, -0.061], ['q', -0.016, -0.059, -0.016, -0.044]], 0.01, 0, 0.0018,
      [[[-0.008, -0.037], [0.058, -0.037], [0.058, -0.049], ['q', 0.057, -0.056, 0.047, -0.056], [0.0, -0.055], ['q', -0.008, -0.054, -0.008, -0.045]]]);
  // A curved, flat-faced trigger blade.
  profile(g, p.steel, [[0.012, -0.03], [0.022, -0.03], ['q', 0.029, -0.043, 0.0255, -0.054], [0.021, -0.054], ['q', 0.022, -0.044, 0.012, -0.033]], 0.0068, 0, 0.0016);
  // Safety: a lever on its drum, with the two marks it points between.
  for (const sx of [-1, 1]) {
    tube(g, p.steel, 0.0056, 0.005, sx * 0.0182, 0.001, 0.05, 20).rotation.set(0, 0, Math.PI / 2);
    profile(g, p.steel, [[0.05, -0.0028], [0.066, -0.0018], [0.0675, 0.0008], [0.066, 0.0034], [0.05, 0.0048]], 0.0034, sx * 0.0214, 0.001);
    box(g, sx < 0 ? whiteDot : redDotPaint, 0.0004, 0.0016, 0.005, sx * 0.0172, 0.0095, 0.05);
  }
  // The pistol grip: raked back, a swell for the palm, a finger groove at the front, a
  // flared base, and a beavertail over the web of the hand. Soft-edged all round.
  const grip: ProfilePt[] = [
    [0.05, -0.03], ['q', 0.048, -0.058, 0.057, -0.07], ['q', 0.066, -0.082, 0.062, -0.098], ['q', 0.06, -0.12, 0.072, -0.137],
    ['q', 0.076, -0.144, 0.088, -0.145], [0.108, -0.145], ['q', 0.12, -0.144, 0.119, -0.132], ['q', 0.117, -0.09, 0.103, -0.052],
    ['q', 0.105, -0.038, 0.12, -0.033], ['q', 0.124, -0.03, 0.121, -0.024], [0.07, -0.024],
  ];
  profile(g, p.furniture, grip, 0.0308, 0, 0.0092);
  // A raised, chequered panel moulded into each side, ribs down the back strap, and the cap over its storage.
  const panel: ProfilePt[] = [[0.067, -0.056], ['q', 0.064, -0.09, 0.075, -0.126], [0.104, -0.128], ['q', 0.108, -0.09, 0.096, -0.058]];
  for (const sx of [-1, 1]) {
    profile(g, p.furnitureDark, panel, 0.0024, sx * 0.0157, 0.0008);
    for (let i = 0; i < 9; i++) {
      const y = -0.064 - i * 0.0072, lean = (i / 9) ** 1.6 * 0.008;
      box(g, p.furnitureDark, 0.0016, 0.0026, 0.026, sx * 0.0171, y, 0.0825 + lean + i * 0.0003, 0.12);
    }
  }
  for (let i = 0; i < 6; i++) box(g, p.furnitureDark, 0.013, 0.0024, 0.0026, 0, -0.078 - i * 0.0085, 0.1125 + i * 0.0011, -0.15);
  for (let i = 0; i < 4; i++) box(g, p.furnitureDark, 0.0135, 0.0024, 0.0026, 0, -0.1 - i * 0.0085, 0.0612 + i * 0.0022, 0.3);
  profile(g, p.furnitureDark, [[0.074, -0.139], [0.115, -0.14], [0.116, -0.1465], [0.076, -0.1465]], 0.03, 0, 0.0025);
}

/** What shows through an ejection port (cut in the side already): the dark chamber, the bolt carrier with its extractor, and the dust cover hanging open below. */
function ejectionPort(g: Group, p: Paint, x: number, y = 0.037, z = 0.002, len = 0.058, h = 0.017): void {
  box(g, slot, 0.0008, h + 0.006, len + 0.006, x - 0.0038, y, z);
  const carrier = tube(g, bright, 0.0085, len * 0.74, x - 0.0095, y + 0.001, z + len * 0.12, 24);
  carrier.scale.set(1, 1, h / 0.02);
  tube(g, p.steel, 0.0068, len * 0.2, x - 0.0092, y + 0.001, z - len * 0.33, 20); // bolt head
  // Dust cover: a sprung door on its hinge rod, dropped open.
  box(g, p.metal, 0.0022, 0.013, len, x + 0.0042, y - h / 2 - 0.0085, z, 0, 0, 0.3);
  box(g, p.metal, 0.003, 0.006, len * 0.2, x + 0.0058, y - h / 2 - 0.009, z, 0, 0, 0.3);
  tube(g, p.steel, 0.0021, len + 0.008, x + 0.0018, y - h / 2 - 0.0022, z, 10);
}

/** Buffer tube and the adjustable carbine stock: a contoured shell with a raised cheek weld, sling slot and a thick rubber pad. */
function carbineStock(g: Group, p: Paint): void {
  tube(g, p.metal, 0.016, 0.19, 0, 0.034, 0.195, 20);
  tube(g, p.metal, 0.02, 0.012, 0, 0.034, 0.108, 8); // castle nut
  for (let i = 0; i < 4; i++) box(g, p.metal, 0.044, 0.004, 0.003, 0, 0.034, 0.104 + i * 0.003, 0, 0, (i * Math.PI) / 4); // its notches
  profile(g, p.metal, [[0.11, 0.05], [0.12, 0.05], [0.122, 0.012], [0.11, 0.012]], 0.034, 0, 0.002); // end plate, sling loop
  // A slim shell that rides the tube: an open triangular frame with a sloping cheek weld on top.
  profile(g, p.furniture, [
    [0.186, 0.055], ['q', 0.21, 0.058, 0.232, 0.062], [0.322, 0.066], [0.322, -0.048], ['q', 0.32, -0.058, 0.308, -0.058],
    ['q', 0.296, -0.056, 0.286, -0.044], ['q', 0.262, -0.012, 0.226, -0.002], [0.196, 0.004], ['q', 0.186, 0.008, 0.186, 0.018],
  ], 0.034, 0, 0.0062, [[[0.268, -0.006], ['q', 0.284, -0.018, 0.297, -0.036], ['q', 0.306, -0.042, 0.306, -0.03], [0.306, 0.0], ['q', 0.304, 0.006, 0.296, 0.006], [0.272, 0.004], ['q', 0.262, 0.001, 0.268, -0.006]]]);
  // Sloped cheek pieces either side, swelling out from the tube.
  section(g, p.furniture, [[-0.0135, 0.062], [0.0135, 0.062], ['q', 0.0245, 0.054, 0.0262, 0.034], [0.021, 0.0265], [-0.021, 0.0265], [-0.0262, 0.034], ['q', -0.0245, 0.054, -0.0135, 0.062]], 0.214, 0.32, 0.006);
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 6; i++) box(g, p.furnitureDark, 0.0022, 0.0125, 0.0036, sx * 0.0252, 0.041, 0.238 + i * 0.0085, 0, 0, sx * 0.14);
    const qd = tube(g, p.steel, 0.0056, 0.0036, sx * 0.0166, 0.017, 0.306, 20);
    qd.rotation.set(0, 0, Math.PI / 2);
    disc(g, slot, 0.0036, sx * 0.0185, 0.017, 0.306, true, 14).rotation.set(0, (sx * Math.PI) / 2, 0);
  }
  // Rubber butt pad, its face grooved.
  profile(g, rubber, [[0.32, 0.069], [0.334, 0.069], ['q', 0.341, 0.066, 0.3405, 0.05], [0.336, -0.05], ['q', 0.335, -0.062, 0.326, -0.062], [0.32, -0.056]], 0.039, 0, 0.005);
  for (let i = 0; i < 9; i++) box(g, slot, 0.031, 0.0018, 0.004, 0, -0.046 + i * 0.0125, 0.3368 + i * 0.00038);
  profile(g, p.furnitureDark, [[0.196, 0.006], [0.246, 0.0], [0.243, -0.008], ['q', 0.22, -0.008, 0.196, -0.004]], 0.014, 0, 0.0028); // adjustment lever
  for (let i = 0; i < 5; i++) box(g, slot, 0.0044, 0.0012, 0.0066, 0, 0.0177, 0.125 + i * 0.0125); // position holes under the tube
}

/** A fixed stock: a one-piece moulded butt sweeping down from the receiver, with a sling slot, cheek rest and pad (battle rifle, machine gun). */
function fixedStock(g: Group, p: Paint, len: number): void {
  profile(g, p.metal, [[0.098, 0.058], [0.135, 0.058], [0.135, 0.004], [0.098, 0.004]], 0.0415, 0, 0.003); // receiver end cap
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
  for (const sx of [-1, 1]) {
    profile(g, p.furnitureDark, [[0.142, 0.0478], [0.334, 0.0478], [0.34, 0.0405], [0.142, 0.0405]], 0.0012, sx * 0.0169, 0.0004);
    for (const z of [0.158, 0.244]) bolt(g, p, sx * 0.0172, -0.018 - (z - 0.158) * 0.18, z, 0.0032, sx);
  }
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

/** A flat plate facing `angle` round the gun's axis (0: the right side, π/2: the top), its middle at (`cx`, `cy`), with `holes` cut right through. */
function plate(g: Object3D, mat: Material, z0: number, z1: number, cx: number, cy: number, width: number, thick: number, angle: number, holes: ProfilePt[][]): void {
  const h = width / 2;
  const m = profile(g, mat, [[z1, -h], [z0, -h], [z0, h], [z1, h]], thick, 0, 0.0006, holes);
  m.rotation.z = angle;
  m.position.set(cx, cy, 0);
}

/**
 * A free-float handguard from `z0` back to `z1` front: eight thin plates, `ax`
 * and `ay` from the middle (`cy`) to the sides and to the top and bottom,
 * with corners cut `c` across. Long slots go right through the sides, the
 * corners and the bottom, so the barrel shows inside.
 */
function handguard(g: Group, p: Paint, z0: number, z1: number, ax: number, ay: number, cy: number, c: number, pitch = 0.044): void {
  const t = 0.0026;
  const long = pitch * 0.72;
  const row = (h: number, shift: number, gap = pitch): ProfilePt[][] => {
    const out: ProfilePt[][] = [];
    for (let z = z0 - 0.026 - shift; z - long > z1 + 0.012; z -= gap) out.push(rounded(long, h, h * 0.49, z - long / 2, 0));
    return out;
  };
  const side = 2 * (ay - c), flat = 2 * (ax - c), cut = c * Math.SQRT2;
  for (const sx of [-1, 1]) {
    plate(g, p.guard, z0, z1, sx * (ax - t / 2), cy, side + 0.001, t, sx > 0 ? 0 : Math.PI, row(Math.min(0.0085, side * 0.42), 0));
    for (const sy of [-1, 1]) {
      const a = Math.atan2(sy, sx);
      plate(g, p.guard, z0, z1, sx * (ax - c / 2) - Math.cos(a) * t / 2, cy + sy * (ay - c / 2) - Math.sin(a) * t / 2, cut + 0.001, t, a, sy < 0 ? row(Math.min(0.0065, cut * 0.45), pitch / 2) : row(Math.min(0.005, cut * 0.36), pitch / 2));
    }
  }
  plate(g, p.guard, z0, z1, 0, cy - ay + t / 2, flat + 0.001, t, -Math.PI / 2, row(0.0075, 0));
  plate(g, p.guard, z0, z1, 0, cy + ay - t / 2, flat + 0.001, t, Math.PI / 2, []);
  const ring = (k: number): ProfilePt[] => [[-ax + c - k * 0.4, cy - ay - k], [ax - c + k * 0.4, cy - ay - k], [ax + k, cy - ay + c - k * 0.4], [ax + k, cy + ay - c + k * 0.4], [ax - c + k * 0.4, cy + ay + k], [-ax + c - k * 0.4, cy + ay + k], [-ax - k, cy + ay - c + k * 0.4], [-ax - k, cy - ay + c - k * 0.4]];
  section(g, p.guard, ring(0.0009), z1 - 0.001, z1 + 0.007, 0.0012, [ring(-0.0034)]); // front lip
  section(g, p.metal, ring(0.0014), z0 - 0.011, z0 + 0.0015, 0.0014, [ring(-0.0034)]); // clamp collar at the receiver
  for (const sx of [-1, 1]) {
    // Clamp bolts, and a sling socket in the side.
    for (const y of [-0.3, 0.3]) bolt(g, p, sx * (ax + 0.0014), cy + side * y, z0 - 0.0048, 0.0023, sx);
    const qd = tube(g, p.steel, 0.0052, 0.003, sx * (ax + 0.0002), cy, z0 - 0.019, 20);
    qd.rotation.set(0, 0, Math.PI / 2);
    disc(g, slot, 0.0034, sx * (ax + 0.0018), cy, z0 - 0.019, true, 16).rotation.set(0, (sx * Math.PI) / 2, 0);
  }
  rail(g, p.guard, cy + ay + 0.0046, z1 + 0.003, z0 - 0.001);
}

/** A cap screw's head on the side of the gun (`sx`: right 1, left −1), with its hex socket. */
function bolt(g: Object3D, p: Paint, x: number, y: number, z: number, r: number, sx: number): void {
  if (!fine) return;
  const m = new Mesh(rod(r, r, 0.0018, 12), p.steel);
  m.rotation.z = Math.PI / 2;
  m.position.set(x + sx * 0.0004, y, z);
  g.add(m);
  disc(g, slot, r * 0.52, x + sx * 0.00135, y, z, true, 6).rotation.set(0, (sx * Math.PI) / 2, 0);
}

/** A stepped barrel from inside the handguard (`z0`) out to the muzzle (`z1`): `r` thick at the back, `rf` in front of the gas block at `gas`. */
function barrel(g: Group, p: Paint, z0: number, z1: number, r: number, rf: number, gas: number): void {
  turned(g, p.steel, [[z1, 0], [z1, rf * 0.8], [z1 + 0.014, rf * 0.8], [z1 + 0.0145, rf - 0.0008], [z1 + 0.0155, rf], [gas - 0.012, rf], [gas - 0.01, r], [z0, r * 1.12], [z0, 0]], 0, 0.03);
}

/** A bipod folded forward under the barrel from `front`: a swivel mount, two tubed legs with their springs and extension collars, and rubber feet. */
function bipod(g: Group, p: Paint, front: number, y = -0.006, spread = 0.012): void {
  profile(g, p.metal, [[front + 0.034, y - 0.006], [front - 0.006, y - 0.006], [front - 0.012, y], [front - 0.006, y + 0.012], [front + 0.034, y + 0.012]], 0.026, 0, 0.002);
  tube(g, p.steel, 0.0045, spread * 2 + 0.02, 0, y - 0.002, front - 0.002, 16).rotation.set(0, 0, Math.PI / 2);
  for (const s of [-1, 1]) {
    const x = s * spread;
    tube(g, p.metal, 0.0062, 0.13, x, y - 0.004, front - 0.07, 18);
    tube(g, p.steel, 0.0044, 0.085, x, y - 0.004, front - 0.17, 16);
    tube(g, p.metal, 0.0076, 0.012, x, y - 0.004, front - 0.13, 18); // extension collar
    tube(g, p.steel, 0.0024, 0.09, x + s * 0.0085, y - 0.002, front - 0.055, 10); // return spring
    turned(g, rubber, [[front - 0.234, 0], [front - 0.234, 0.0055], [front - 0.229, 0.0082], [front - 0.214, 0.0078], [front - 0.206, 0.005], [front - 0.206, 0]], x, y - 0.004, 18);
  }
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
    profile(g, black, [[-0.044, 0.02], [0.088, 0.02], ['q', 0.096, 0.03, 0.092, 0.058], [-0.036, 0.058], ['q', -0.046, 0.04, -0.044, 0.02]], 0.008, 0.0175, 0.0022, [rounded(0.056, 0.0165, 0.003, 0.001, 0.0375)]);
    profile(g, black, [[0.044, 0.04], [0.064, 0.04], [0.07, 0.06], [0.05, 0.062]], 0.012, 0.022, 0.002); // brass deflector
    ejectionPort(g, p, 0.0215);
    // Forward assist: a round button on its angled housing.
    const fa = tube(g, black, 0.0082, 0.03, 0.0225, 0.043, 0.08, 24);
    fa.rotation.set(Math.PI / 2, 0, -0.42);
    const fb = tube(g, p.steel, 0.0066, 0.008, 0.031, 0.043, 0.0985, 22);
    fb.rotation.set(Math.PI / 2, 0, -0.42);
    // Charging handle: the T at the back of the rail, latch on the left.
    profile(g, black, [[0.104, 0.054], [0.128, 0.054], ['q', 0.132, 0.058, 0.128, 0.062], [0.104, 0.062]], 0.04, 0, 0.002);
    box(g, black, 0.012, 0.007, 0.016, -0.024, 0.058, 0.122);
    rail(g, black, 0.067, -0.142, 0.1);
    // Lower receiver: the body over the trigger, cut away underneath ahead of the guard, the
    // rear curving up into the buffer tube's boss, the front pivot lug.
    profile(g, black, [[-0.1, 0.012], [0.098, 0.012], ['q', 0.11, 0.012, 0.112, 0.024], [0.112, 0.048], [0.12, 0.048], [0.12, 0.006], ['q', 0.116, -0.012, 0.098, -0.022],
      ['q', 0.09, -0.028, 0.08, -0.03], [0.064, -0.03], [-0.014, -0.03], ['q', -0.02, -0.02, -0.026, -0.006], [-0.1, -0.006]], 0.032, 0, 0.0028);
    // The magwell, flaring out at the bottom lip, with the grip-groove front.
    profile(g, black, [[-0.104, 0.0], [-0.016, 0.0], [-0.016, -0.066], ['q', -0.015, -0.076, -0.006, -0.083], [-0.006, -0.088], [-0.03, -0.088], [-0.106, -0.088], ['q', -0.118, -0.088, -0.115, -0.076], ['q', -0.104, -0.052, -0.104, -0.03]], 0.036, 0, 0.004);
    profile(g, black, [[-0.115, -0.08], [-0.004, -0.08], [-0.004, -0.09], [-0.115, -0.09]], 0.04, 0, 0.0025); // flared lip
    for (let i = 0; i < 5; i++) box(g, slot, 0.026, 0.0022, 0.003, 0, -0.03 - i * 0.009, -0.1066 + i * 0.0003);
    for (const sx of [-1, 1]) profile(g, black, [[-0.099, -0.012], [-0.028, -0.012], [-0.027, -0.072], [-0.105, -0.072], ['q', -0.1, -0.05, -0.099, -0.032]], 0.0022, sx * 0.0181, 0.001, [[[-0.094, -0.017], [-0.033, -0.017], [-0.032, -0.067], [-0.099, -0.067], ['q', -0.095, -0.05, -0.094, -0.032]]]); // the forging's raised edge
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
    handguard(g, p, -0.1475, f.guardFront, 0.0215, 0.0245, 0.0345, 0.0095);
    tube(g, p.steel, 0.0032, 0.24, 0, 0.0475, -0.29, 12); // gas tube
    profile(g, p.steel, [[-0.41, 0.018], [-0.385, 0.018], [-0.385, 0.05], [-0.41, 0.05]], 0.02, 0, 0.002); // gas block
    barrel(g, p, -0.15, f.barrelEnd, 0.0108, 0.0092, -0.4);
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
    box(g, bright, 0.006, 0.0145, 0.034, 0.0165, 0.0495, -0.134);
    box(g, p.steel, 0.006, 0.0145, 0.012, 0.0158, 0.0495, -0.1565);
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
    turned(g, p.steel, [[f.barrelEnd, 0], [f.barrelEnd, 0.0072], [f.barrelEnd + 0.014, 0.0072], [f.barrelEnd + 0.0145, 0.0084], [f.guardFront - 0.012, 0.0084], [f.guardFront - 0.012, 0.0125], [f.guardFront - 0.004, 0.0132], [f.guardFront + 0.01, 0.0132], [f.guardFront + 0.01, 0]], 0, 0.03);
    pickStock(g, p, () => skeletonStock(g, p));
  },
  shotgun(g, p, f) {
    const black = p.metal;
    // Stamped receiver, folded from sheet: flat sides with a long pressed dimple over the
    // magazine, the trunnion's rivets, and a rolled edge along the top under the dust cover.
    profile(g, black, [[-0.215, -0.03], [0.1, -0.03], [0.104, -0.024], [0.104, 0.034], [-0.215, 0.034]], 0.043, 0, 0.0026);
    for (const sx of [-1, 1]) {
      const x = sx * 0.0215;
      span(g, black, 0.003, 0.004, x, 0.0325, -0.21, 0.1); // rolled rail
      profile(g, black, [[-0.196, -0.004], [-0.14, -0.004], [-0.13, -0.012], [-0.02, -0.012], [-0.014, -0.018], [-0.02, -0.0245], [-0.19, -0.0245], [-0.198, -0.018]], 0.0026, x, 0.0012, [[[-0.186, -0.01], [-0.142, -0.01], [-0.132, -0.0175], [-0.026, -0.0175], [-0.026, -0.0205], [-0.186, -0.0205]]]);
      for (const [z, y] of [[-0.205, 0.022], [-0.205, 0.006], [-0.184, 0.024], [-0.184, 0.008], [0.052, -0.016], [0.088, 0.018], [0.088, -0.016], [0.006, -0.014], [0.03, -0.014]] as const) {
        const r = new Mesh(rod(0.0031, 0.0034, 0.0022, 14), p.steel);
        r.rotation.z = -sx * Math.PI / 2;
        r.position.set(x + sx * 0.0006, y, z);
        g.add(r);
      }
    }
    // Domed dust cover with its strengthening ribs, stepped into the rear sight block, open at the right over the bolt.
    const dome = (w: number, top: number): ProfilePt[] => [[-w, 0.033], [w, 0.033], [w, 0.041], ['q', w, top, w * 0.35, top], [-w * 0.35, top], ['q', -w, top, -w, 0.041]];
    section(g, black, dome(0.0195, 0.0605), -0.17, 0.096, 0.004);
    for (const z of [0.05, 0.066, 0.082]) section(g, black, dome(0.0208, 0.0618), z - 0.0032, z + 0.0032, 0.0014);
    section(g, black, dome(0.0222, 0.0622), -0.216, -0.166, 0.003);
    span(g, black, 0.02, 0.007, 0, 0.0625, -0.2, 0.09); // rail base on the cover
    rail(g, black, 0.067, -0.2, 0.09);
    // Bolt carrier in its slot, the charging handle standing out from it, and the long safety lever.
    span(g, slot, 0.0016, 0.013, 0.0198, 0.0415, -0.165, 0.02);
    span(g, bright, 0.003, 0.0105, 0.0198, 0.0412, -0.15, -0.045);
    span(g, p.steel, 0.0034, 0.004, 0.0205, 0.0372, -0.16, 0.02);
    limb(g, p.steel, new Vector3(0.019, 0.041, -0.135), new Vector3(0.036, 0.0425, -0.138), 0.0042, 0.0038, 14);
    turned(g, p.steel, [[-0.146, 0], [-0.146, 0.0055], [-0.142, 0.0072], [-0.134, 0.0072], [-0.13, 0.0055], [-0.13, 0]], 0.04, 0.0425, 20);
    profile(g, p.steel, [[0.076, 0.014], [0.086, 0.018], [0.084, 0.0275], [0.06, 0.0305], [-0.03, 0.0305], [-0.036, 0.0265], [-0.03, 0.0225], [0.05, 0.0215], [0.068, 0.014]], 0.0024, 0.0238, 0.0009);
    box(g, p.steel, 0.006, 0.01, 0.006, 0.0262, 0.0262, -0.024);
    tube(g, p.steel, 0.0062, 0.004, 0.0242, 0.0215, 0.077, 20).rotation.set(0, 0, Math.PI / 2);
    // Magazine well lip and the catch paddle behind it.
    profile(g, black, [[-0.122, -0.024], [-0.02, -0.024], [-0.02, -0.043], [-0.026, -0.046], [-0.116, -0.046], [-0.122, -0.043]], 0.046, 0, 0.003);
    profile(g, p.steel, [[-0.016, -0.03], [-0.006, -0.03], [-0.004, -0.05], [-0.01, -0.062], [-0.016, -0.06], [-0.012, -0.05]], 0.016, 0, 0.0016);
    // Front trunnion, then a railed handguard with the gas tube running through the top of it.
    profile(g, black, [[-0.24, -0.018], [-0.212, -0.026], [-0.212, 0.05], [-0.24, 0.047]], 0.04, 0, 0.003);
    handguard(g, p, -0.2175, f.guardFront + 0.01, 0.0225, 0.0295, 0.0325, 0.0105);
    tube(g, p.steel, 0.0085, 0.27, 0, 0.0505, -0.38, 20);
    // Gas block with its regulator, and the hooded front sight.
    profile(g, black, [[f.guardFront - 0.052, 0.016], [f.guardFront - 0.004, 0.016], [f.guardFront - 0.004, 0.06], [f.guardFront - 0.012, 0.064], [f.guardFront - 0.034, 0.064], [f.guardFront - 0.052, 0.044]], 0.026, 0, 0.003);
    tube(g, p.steel, 0.0078, 0.016, 0, 0.052, f.guardFront - 0.046, 20);
    for (const sx of [-1, 1]) box(g, black, 0.0025, 0.018, 0.014, sx * 0.0075, 0.071, f.guardFront - 0.02);
    box(g, p.steel, 0.0022, 0.016, 0.0022, 0, 0.07, f.guardFront - 0.02);
    // Thick barrel, with a cooling-ringed collar behind the muzzle.
    const e = f.barrelEnd;
    turned(g, p.steel, [[e, 0], [e, 0.0112], [e + 0.018, 0.0112], [e + 0.0185, 0.0165], [e + 0.024, 0.0165], [e + 0.025, 0.0145], [e + 0.03, 0.0145], [e + 0.031, 0.0165], [e + 0.036, 0.0165], [e + 0.037, 0.0145], [e + 0.042, 0.0145], [e + 0.043, 0.0165], [e + 0.05, 0.0165], [e + 0.054, 0.0132], [f.guardFront - 0.05, 0.0132], [f.guardFront - 0.048, 0.015], [-0.22, 0.015], [-0.22, 0]], 0, 0.03);
    pickStock(g, p, () => folderStock(g, p));
  },
  battle(g, p, f) {
    const black = p.metal;
    // One long extruded upper from the stock hinge to the front of the forend: a flat
    // top, sides that step in twice, ribs milled along them, and the forend cut through with vents.
    const shell = (w: number, y0: number): ProfilePt[] => [[-w * 0.72, y0], [w * 0.72, y0], [w, y0 + 0.008], [w, 0.047], [w * 0.62, 0.0605], [-w * 0.62, 0.0605], [-w, 0.047], [-w, y0 + 0.008]];
    section(g, black, shell(0.0215, 0.004), -0.245, 0.11, 0.003);
    for (const sx of [-1, 1]) {
      const x = sx * 0.0215;
      const vents: ProfilePt[][] = [];
      for (let i = 0; i < 6; i++) { const z = -0.27 - i * 0.031; vents.push([[z, 0.0275], [z - 0.019, 0.0275], [z - 0.0225, 0.0395], [z - 0.0035, 0.0395]]); }
      profile(g, black, [[-0.24, 0.012], [f.guardFront + 0.115, 0.012], [f.guardFront + 0.108, 0.0205], [f.guardFront, 0.0205], [f.guardFront, 0.048], [-0.24, 0.048]], 0.0036, sx * 0.0197, 0.0011, vents);
      span(g, black, 0.0024, 0.0028, x, 0.0452, f.guardFront + 0.004, 0.106); // long milled rib
      for (const [z, y] of [[-0.214, 0.018], [-0.2, 0.0405], [0.098, 0.012], [0.098, 0.04]] as const) bolt(g, p, x, y, z, 0.0032, sx);
      // Side rail at the front.
      const r = new Group();
      rail(r, black, 0, f.guardFront + 0.004, f.guardFront + 0.075);
      r.rotation.z = (-sx * Math.PI) / 2;
      r.position.set(sx * 0.0255, 0.031, 0);
      g.add(r);
    }
    section(g, black, [[-0.0205, 0.046], [0.0205, 0.046], [0.0134, 0.0605], [-0.0134, 0.0605]], f.guardFront, -0.24, 0.002); // top of the forend
    section(g, black, [[-0.0135, 0.004], [0.0135, 0.004], [0.02, 0.0135], [0.0165, 0.0135], [0.0115, 0.0075], [-0.0115, 0.0075], [-0.0165, 0.0135], [-0.02, 0.0135]], f.guardFront + 0.06, -0.24, 0.001); // and its floor
    { const r = new Group(); rail(r, black, 0, f.guardFront + 0.062, -0.27); r.rotation.z = Math.PI; r.position.y = 0.0015; g.add(r); }
    rail(g, black, 0.067, f.guardFront + 0.002, 0.108);
    // Raised ejection housing on the right with the bolt behind it, and the brass deflector.
    profile(g, black, [[-0.048, 0.014], [0.052, 0.014], [0.06, 0.022], [0.054, 0.052], [-0.044, 0.052], [-0.052, 0.022]], 0.005, 0.0235, 0.0018, [rounded(0.064, 0.0165, 0.003, 0.002, 0.037)]);
    ejectionPort(g, p, 0.0262, 0.037, 0.002, 0.066);
    profile(g, black, [[0.046, 0.026], [0.062, 0.026], [0.068, 0.046], [0.05, 0.048]], 0.007, 0.027, 0.002);
    // Charging handle on the left, reaching out of its long slot.
    span(g, slot, 0.001, 0.0065, -0.0217, 0.0385, -0.23, -0.02);
    box(g, p.steel, 0.012, 0.007, 0.013, -0.0265, 0.0385, -0.16);
    profile(g, p.steel, [[-0.172, 0.031], [-0.15, 0.031], [-0.148, 0.046], [-0.174, 0.046]], 0.009, -0.0365, 0.0026);
    for (let i = 0; i < 4; i++) box(g, p.steel, 0.0016, 0.013, 0.0022, -0.0412, 0.0385, -0.169 + i * 0.0052);
    // Polymer lower: a deep housing with a flared, ribbed magazine well.
    profile(g, p.furniture, [[-0.118, 0.007], [0.1, 0.007], [0.1, -0.014], ['q', 0.096, -0.03, 0.08, -0.031], [-0.018, -0.031], [-0.02, -0.066], ['q', -0.018, -0.078, -0.014, -0.082], [-0.02, -0.086], [-0.116, -0.086], [-0.122, -0.082], ['q', -0.117, -0.076, -0.117, -0.068]], 0.042, 0, 0.0048);
    for (const sx of [-1, 1]) {
      const x = sx * 0.0211;
      profile(g, p.furniture, [[-0.111, -0.004], [-0.024, -0.004], [-0.026, -0.07], [-0.109, -0.07]], 0.0034, x, 0.0014, [[[-0.104, -0.022], [-0.032, -0.022], [-0.033, -0.063], [-0.102, -0.063]]]);
      profile(g, p.furnitureDark, [[-0.103, -0.023], [-0.033, -0.023], [-0.034, -0.062], [-0.101, -0.062]], 0.0006, x + sx * 0.0002, 0);
      for (let i = 0; i < 4; i++) box(g, p.furniture, 0.0042, 0.0046, 0.064, x, -0.0305 - i * 0.008, -0.068);
      tube(g, p.steel, 0.0042, 0.003, x, -0.004, 0.088, 18).rotation.set(0, 0, Math.PI / 2); // takedown pin
      tube(g, p.steel, 0.0026, 0.0026, x, -0.013, 0.022, 14).rotation.set(0, 0, Math.PI / 2);
      profile(g, p.steel, rounded(0.012, 0.011, 0.003, -0.012, -0.018), 0.005, x + sx * 0.0012, 0.0014); // magazine release
    }
    profile(g, p.steel, [[-0.034, 0.012], [-0.022, 0.012], [-0.018, -0.006], [-0.03, -0.006]], 0.0035, -0.0232, 0.0011); // bolt release
    // Barrel with its gas block and regulator standing proud of the forend, and a folded front sight.
    const w = f.guardFront;
    barrel(g, p, -0.24, f.barrelEnd, 0.0122, 0.0102, w - 0.03);
    profile(g, p.steel, [[w - 0.036, 0.0165], [w + 0.004, 0.0165], [w + 0.004, 0.056], [w - 0.028, 0.056], [w - 0.036, 0.046]], 0.027, 0, 0.0035);
    tube(g, p.steel, 0.0068, 0.02, 0, 0.0475, w - 0.042, 20);
    tube(g, p.steel, 0.0082, 0.006, 0, 0.0475, w - 0.05, 12);
    pickStock(g, p, () => scarStock(g, p));
  },
  lmg(g, p, f) {
    const black = p.metal;
    const w = f.guardFront;
    // Pressed-steel receiver: slab sides with two long stamped channels, a riveted lower
    // rail, reinforcing plates at the front, and a flat feed cover on top.
    profile(g, black, [[-0.205, -0.024], [-0.198, -0.03], [0.1, -0.03], [0.108, -0.022], [0.108, 0.036], [-0.205, 0.036]], 0.052, 0, 0.003);
    for (const sx of [-1, 1]) {
      const x = sx * 0.026;
      const channel = (y0: number, y1: number, z0: number, z1: number): void => { profile(g, black, [[z0, y0], [z1, y0], [z1, y1], [z0, y1]], 0.0026, x, 0.0012, [[[z0 + 0.005, y0 + 0.0028], [z1 - 0.005, y0 + 0.0028], [z1 - 0.005, y1 - 0.0028], [z0 + 0.005, y1 - 0.0028]]]); };
      channel(-0.0155, -0.0025, -0.12, 0.098);
      if (sx > 0) channel(0.003, 0.029, -0.075, 0.098);
      profile(g, black, [[-0.203, -0.026], [-0.13, -0.026], [-0.124, -0.018], [-0.124, 0.028], [-0.132, 0.034], [-0.203, 0.034]], 0.004, x, 0.0014);
      for (let i = 0; i < 8; i++) bolt(g, p, x, -0.0225, -0.108 + i * 0.029, 0.0025, sx);
      for (const [z, y] of [[-0.19, 0.024], [-0.19, -0.014], [-0.14, 0.024], [-0.14, -0.014]] as const) bolt(g, p, x + sx * 0.0018, y, z, 0.0032, sx);
    }
    // Cocking handle on the right in its slot.
    span(g, slot, 0.001, 0.005, 0.0282, 0.0005, -0.115, 0.06);
    box(g, p.steel, 0.012, 0.006, 0.012, 0.033, 0.0005, -0.1);
    turned(g, p.steel, [[-0.116, 0], [-0.116, 0.005], [-0.111, 0.0062], [-0.092, 0.0062], [-0.086, 0.0048], [-0.086, 0]], 0.0415, 0.0005, 20);
    // Feed cover: stepped, hinged at the front, ribs pressed across it, a latch each side at the back.
    profile(g, black, [[-0.182, 0.036], [0.062, 0.036], [0.062, 0.052], ['q', 0.056, 0.0605, 0.044, 0.0605], [-0.15, 0.0605], ['q', -0.166, 0.0605, -0.182, 0.05]], 0.05, 0, 0.0045);
    for (const sx of [-1, 1]) {
      profile(g, black, [[-0.13, 0.0415], [0.02, 0.0415], [0.026, 0.0455], [0.02, 0.0515], [-0.13, 0.0515], [-0.137, 0.0465]], 0.0022, sx * 0.0252, 0.001);
      box(g, p.steel, 0.006, 0.008, 0.014, sx * 0.0262, 0.046, 0.05);
    }
    tube(g, p.steel, 0.0048, 0.056, 0, 0.043, -0.186, 18).rotation.set(0, 0, Math.PI / 2); // hinge pin
    profile(g, black, [[0.06, 0.036], [0.106, 0.036], [0.106, 0.048], [0.098, 0.0565], [0.06, 0.0565]], 0.036, 0, 0.0026); // top of the back plate
    span(g, black, 0.02, 0.008, 0, 0.0615, -0.15, 0.1);
    rail(g, black, 0.067, -0.15, 0.1);
    // Feed tray on the left: a lipped shelf, the belt of linked rounds sweeping down off it into the pouch.
    profile(g, black, [[-0.124, 0.006], [-0.036, 0.006], [-0.036, 0.0125], [-0.124, 0.0125]], 0.02, -0.0335, 0.002);
    profile(g, black, [[-0.124, 0.03], [-0.036, 0.03], [-0.036, 0.036], [-0.124, 0.036]], 0.018, -0.0325, 0.002);
    box(g, slot, 0.001, 0.02, 0.084, -0.0265, 0.0215, -0.08);
    const N = 9;
    for (let i = 0; i < N; i++) {
      // Each round lies along the gun; the belt goes out, over and down.
      const t = i / (N - 1), a = Math.min(1, Math.max(0, (t - 0.12) / 0.42)) * (Math.PI / 2) * 1.06;
      const R = 0.0115, out = 0.0275 + Math.min(t, 0.12) * 0.08, down = Math.max(0, t - 0.54) * 0.135;
      const x = -(out + Math.sin(a) * R + 0.004), y = 0.0205 - (1 - Math.cos(a)) * R - down;
      turned(g, brass, [[-0.1, 0.0032], [-0.096, 0.0044], [-0.06, 0.0047], [-0.058, 0.004], [-0.0565, 0.0047], [-0.055, 0.0047], [-0.055, 0]], x, y, 14);
      turned(g, copper, [[-0.119, 0], [-0.113, 0.0019], [-0.1, 0.0031]], x, y, 12);
      if (i < N - 1) box(g, p.steel, 0.0105, 0.0015, 0.011, x - Math.cos(a) * 0.004 - 0.001, y - Math.sin(a) * 0.004 + 0.0032, -0.078, 0, 0, a);
    }
    // Trunnion, then the barrel under a vented heat shield, with the gas tube below it.
    profile(g, black, [[-0.236, -0.018], [-0.2, -0.026], [-0.2, 0.054], [-0.226, 0.054], [-0.236, 0.046]], 0.046, 0, 0.003);
    const arc = (r: number, a0: number, a1: number): [number, number][] => Array.from({ length: 13 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / 12; return [Math.sin(a) * r, 0.031 + Math.cos(a) * r]; });
    for (const [z0, z1] of [[-0.238, -0.252], [-0.284, -0.292], [-0.324, -0.332], [-0.364, -0.372], [w + 0.106, w + 0.088]] as const) section(g, p.guard, [...arc(0.0245, -2.1, 2.1), ...arc(0.0222, 2.1, -2.1)], z1, z0, 0.0006);
    for (const a of [-1.85, -1.1, -0.36, 0.36, 1.1, 1.85]) {
      const m = box(g, p.guard, 0.0085, 0.0023, w * -1 - 0.33 + 0.002, Math.sin(a) * 0.0233, 0.031 + Math.cos(a) * 0.0233, (w + 0.09 - 0.24) / 2);
      m.rotation.z = -a;
    }
    // Lower handguard round the gas tube, for the hand and the foregrip.
    tube(g, p.steel, 0.0088, 0.27, 0, 0.003, -0.35, 22);
    section(g, p.furniture, [[-0.014, -0.0105], [0.014, -0.0105], [0.023, -0.002], [0.0245, 0.014], [0.0205, 0.014], [0.019, 0.001], [0.012, -0.006], [-0.012, -0.006], [-0.019, 0.001], [-0.0205, 0.014], [-0.0245, 0.014], [-0.023, -0.002]], w + 0.05, -0.236, 0.002);
    for (const sx of [-1, 1]) for (let i = 0; i < 6; i++) box(g, p.furnitureDark, 0.0025, 0.009, 0.013, sx * 0.0243, 0.0045, -0.262 - i * 0.026, 0, 0, sx * -0.12);
    // Heavy barrel, quick-change, with its carrying handle swung over to the left.
    const e = f.barrelEnd;
    turned(g, p.steel, [[e, 0], [e, 0.0094], [e + 0.016, 0.0094], [e + 0.0165, 0.0112], [w - 0.05, 0.0118], [w - 0.046, 0.0135], [-0.22, 0.0152], [-0.22, 0]], 0, 0.03);
    limb(g, p.steel, new Vector3(-0.012, 0.052, -0.252), new Vector3(-0.034, 0.072, -0.262), 0.004, 0.004, 12);
    turned(g, rubber, [[-0.352, 0], [-0.352, 0.0065], [-0.347, 0.0088], [-0.262, 0.0088], [-0.256, 0.0068], [-0.256, 0]], -0.0365, 0.0745, 22);
    // Gas block with its regulator and the winged front sight, a railed bracket behind, then the bipod.
    profile(g, p.steel, [[w - 0.04, -0.012], [w + 0.006, -0.012], [w + 0.006, 0.048], [w - 0.012, 0.056], [w - 0.03, 0.056], [w - 0.04, 0.044]], 0.026, 0, 0.0035);
    tube(g, p.steel, 0.0076, 0.02, 0, 0.003, w - 0.046, 20);
    for (const sx of [-1, 1]) profile(g, p.steel, [[w - 0.03, 0.05], [w - 0.008, 0.05], [w - 0.012, 0.076], [w - 0.022, 0.078], [w - 0.03, 0.07]], 0.0028, sx * 0.0088, 0.0009);
    box(g, p.steel, 0.0024, 0.026, 0.0024, 0, 0.064, w - 0.019);
    profile(g, black, [[w + 0.004, 0.05], [w + 0.09, 0.05], [w + 0.09, 0.0655], [w + 0.004, 0.0655]], 0.018, 0, 0.002);
    rail(g, black, 0.0675, w + 0.004, w + 0.092);
    bipod(g, p, w - 0.046, -0.01, 0.0165);
    pickStock(g, p, () => fixedStock(g, p, 0.19));
  },
  launcher(g, p, f) {
    const black = p.metal;
    const y = TUBE_Y;
    const r = TUBE_R;
    const back = 0.42;
    // The launch tube, olive with a dark band at each end, flared at the front and back.
    const len = back - f.barrelEnd;
    tube(g, p.furniture, r, len, 0, y, (back + f.barrelEnd) / 2, 32);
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
    for (const z of [f.barrelEnd + 0.12, back - 0.12]) turned(g, warnPaint, [[z - 0.007, r + 0.0004], [z - 0.007, r + 0.0008], [z + 0.007, r + 0.0008], [z + 0.007, r + 0.0004]], 0, y, 32);
    for (let z = -0.42; z < 0.3; z += 0.09) turned(g, p.furnitureDark, [[z - 0.006, r - 0.001], [z - 0.004, r + 0.0022], [z + 0.004, r + 0.0022], [z + 0.006, r - 0.001]], 0, y, 32);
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
    section(g, p.guard, rounded(0.08, 0.1, 0.012, cx, cy), -0.17, 0.08, 0.008);
    section(g, p.metal, rounded(0.084, 0.02, 0.006, cx, cy + 0.04), -0.165, 0.075, 0.004);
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
    box(g, warnPaint, 0.002, 0.026, 0.05, r + 0.0012, y, 0.27);
  },
  sniper(g, p, f) {
    const black = p.metal;
    // A round action, turned from bar, with a flat milled over the port, and the scope base screwed along it.
    turned(g, black, [[-0.206, 0], [-0.206, 0.0205], [-0.203, 0.0215], [0.082, 0.0215], [0.092, 0.0195], [0.096, 0.017], [0.096, 0]], 0, 0.034, 44);
    turned(g, p.steel, [[-0.2, 0.021], [-0.2, 0.0236], [-0.19, 0.0236], [-0.19, 0.021]], 0, 0.034, 44); // recoil lug
    profile(g, black, [[-0.19, 0.05], [0.088, 0.05], [0.088, 0.0605], [-0.19, 0.0625]], 0.019, 0, 0.002);
    rail(g, black, 0.067, -0.19, 0.09);
    for (const z of [-0.17, -0.14, 0.05, 0.078]) for (const sx of [-1, 1]) bolt(g, p, sx * 0.0095, 0.0565, z, 0.0022, sx);
    // Chassis the action beds into: machined sides with pockets, a flared magazine well, and a beaver-tail to the forend.
    profile(g, p.furniture, [
      [-0.212, 0.03], [0.1, 0.03], [0.102, -0.004], ['q', 0.098, -0.026, 0.08, -0.031], [-0.004, -0.031], [-0.006, -0.056], ['q', -0.005, -0.064, 0.0, -0.068], [-0.004, -0.073],
      [-0.1, -0.073], [-0.106, -0.068], ['q', -0.101, -0.062, -0.102, -0.054], [-0.108, -0.034], [-0.16, -0.022], ['q', -0.2, -0.014, -0.212, 0.002],
    ], 0.047, 0, 0.0045);
    for (const sx of [-1, 1]) {
      const x = sx * 0.0236;
      // Raised frames left round milled pockets.
      profile(g, p.furniture, [[-0.2, 0.024], [0.094, 0.024], [0.095, -0.004], [0.078, -0.0245], [-0.094, -0.0245], [-0.15, -0.0125], [-0.2, -0.002]], 0.0034, x, 0.0014, [
        [[-0.19, 0.0185], [-0.128, 0.0185], [-0.122, 0.012], [-0.128, -0.011], [-0.148, -0.0065], [-0.19, 0.002]],
        [[-0.108, 0.0185], [-0.032, 0.0185], [-0.026, 0.012], [-0.034, -0.0185], [-0.094, -0.0185], [-0.112, -0.0145], [-0.115, 0.012]],
      ]);
      profile(g, p.furnitureDark, [[-0.191, 0.0195], [-0.127, 0.0195], [-0.121, 0.012], [-0.127, -0.012], [-0.148, -0.0075], [-0.191, 0.001]], 0.0008, x, 0);
      profile(g, p.furnitureDark, [[-0.109, 0.0195], [-0.031, 0.0195], [-0.025, 0.012], [-0.033, -0.0195], [-0.095, -0.0195], [-0.113, -0.0155], [-0.116, 0.012]], 0.0008, x, 0);
      for (let i = 0; i < 5; i++) box(g, p.furnitureDark, 0.0046, 0.0032, 0.07, x * 0.985, -0.037 - i * 0.0058, -0.054);
      for (const [z, y] of [[-0.18, -0.006], [0.084, 0.013], [0.066, -0.016]] as const) bolt(g, p, x + sx * 0.0014, y, z, 0.0031, sx);
      tube(g, p.steel, 0.0024, 0.003, x + sx * 0.0012, -0.012, 0.022, 14).rotation.set(0, 0, Math.PI / 2);
    }
    // Port with the bolt closed behind it.
    const flat = rounded(0.078, 0.0165, 0.004, -0.02, 0.0435);
    profile(g, slot, flat, 0.002, 0.0192, 0);
    tube(g, bright, 0.0105, 0.07, 0.0106, 0.043, -0.02, 24);
    box(g, p.steel, 0.0016, 0.0044, 0.03, 0.0206, 0.0425, -0.04); // extractor
    // Bolt: fluted body showing behind the action, a swept handle, a turned knob, the shroud and cocking piece.
    turned(g, bright, [[0.09, 0], [0.09, 0.0118], [0.106, 0.0118], [0.106, 0]], 0, 0.034, 30);
    limb(g, p.steel, new Vector3(0.012, 0.03, 0.098), new Vector3(0.05, 0.009, 0.103), 0.0058, 0.0046, 18);
    {
      const k = new Group();
      turned(k, p.steel, [[-0.004, 0], [-0.004, 0.0052], [0.0, 0.0062], [0.006, 0.0092], [0.024, 0.0102], [0.03, 0.0088], [0.033, 0.0055], [0.033, 0]], 0, 0, 26);
      for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; box(k, p.steel, 0.0016, 0.0016, 0.014, Math.cos(a) * 0.0099, Math.sin(a) * 0.0099, 0.0155, 0, 0, a); }
      k.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), new Vector3(0.038, -0.021, 0.005).normalize());
      k.position.set(0.049, 0.0095, 0.103);
      g.add(k);
    }
    turned(g, black, [[0.106, 0], [0.106, 0.0165], [0.128, 0.0158], [0.136, 0.0118], [0.136, 0]], 0, 0.034, 32);
    tube(g, bright, 0.0042, 0.008, 0, 0.034, 0.138, 14);
    handguard(g, p, -0.2135, f.guardFront, 0.0235, 0.0245, 0.0345, 0.0105, 0.048);
    // Heavy barrel, fluted: six long grooves with rounded ends, tapering to the thread.
    const e = f.barrelEnd, g0 = f.guardFront, len = g0 - e;
    turned(g, p.steel, [[e, 0], [e, 0.0095], [e + 0.018, 0.0095], [e + 0.0185, 0.0122], [e + 0.05, 0.0124], [e + 0.052, 0.0112], [g0 + 0.02, 0.0126], [-0.2, 0.0165], [-0.2, 0]], 0, 0.03, 36);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const m = box(g, p.steel, 0.0062, 0.0036, len - 0.07, Math.cos(a) * 0.0108, 0.03 + Math.sin(a) * 0.0108, (e + 0.056 + g0 - 0.014) / 2);
      m.rotation.set(0, 0, a - Math.PI / 2);
    }
    bipod(g, p, f.guardFront + 0.03, 0.001, 0.0135);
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
    foldedIron(g, black, 0.085, 1);
    foldedIron(g, black, front, -1);
  }
  const sight = point(g, 0, sightY, -0.035);

  // Laser unit on the left side rail; a weapon light on the right side.
  const lz = f.guardFront + lightBack(l);
  const side = sideMount(l);
  const lx = -side;
  if (topLaser(l)) {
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
  // A side-mounted aiming laser: its rail clamp, a sealed case with a ribbed battery cap, lens barrels in the nose.
  box(g, black, 0.014, 0.018, 0.034, lx + 0.014, 0.03, lz - 0.006);
  section(g, p.furniture, [[lx - 0.011, 0.0135], [lx + 0.012, 0.0135], [lx + 0.0145, 0.017], [lx + 0.0145, 0.043], [lx + 0.011, 0.0475], [lx - 0.009, 0.0475], [lx - 0.0145, 0.041], [lx - 0.0145, 0.0175]], lz - 0.036, lz + 0.034, 0.0026);
  for (let i = 0; i < 5; i++) box(g, p.furnitureDark, 0.0016, 0.0205, 0.003, lx - 0.0146, 0.0295, lz - 0.004 + i * 0.0068);
  turned(g, p.furnitureDark, [[lz + 0.033, 0], [lz + 0.033, 0.0094], [lz + 0.042, 0.0094], [lz + 0.0435, 0.0082], [lz + 0.0435, 0]], lx, 0.031, 22);
  const [ex, ey] = laserAt(l);
  turned(g, black, [[lz - 0.0395, 0.0042], [lz - 0.0402, 0.0062], [lz - 0.034, 0.0062]], ex, ey, 20);
  turned(g, black, [[lz - 0.0395, 0.0036], [lz - 0.0402, 0.0054], [lz - 0.034, 0.0054]], lx - 0.004, 0.0215, 20);
  disc(g, LASER_LENS[l.laser] ?? slot, 0.0042, ex, ey, lz - 0.0393, false, 14);
  disc(g, scopeLens, 0.0037, lx - 0.004, 0.0215, lz - 0.0393, false, 14); // infra-red window
  }
  const laser = point(g, ...laserAt(l));
  const torch = TORCHES[l.torch];
  if (torch.head > 0) {
    const hr = torch.head;
    // A turned weapon light on its arm: knurled battery tube, cooling fins, a crenellated bezel and a tail switch.
    const nose = lz - 0.0865 - (hr - 0.016) * 2;
    box(g, black, 0.013, 0.014, 0.03, side - 0.014, 0.03, lz - 0.01);
    turned(g, black, [[nose + 0.002, hr - 0.0022], [nose - 0.0025, hr - 0.0012], [nose - 0.0025, hr], [nose + 0.014, hr], [nose + 0.017, hr - 0.001], [nose + 0.03, 0.0125], [nose + 0.031, 0.0108], [nose + 0.033, 0.0108], [nose + 0.034, 0.0125], [nose + 0.036, 0.0125], [nose + 0.037, 0.0108], [nose + 0.039, 0.0108], [nose + 0.04, 0.0118], [lz + 0.026, 0.0118], [lz + 0.028, 0.0132], [lz + 0.043, 0.0132], [lz + 0.0445, 0.012], [lz + 0.0445, 0]], side, 0.03, 32);
    for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; box(g, black, 0.0018, 0.0014, 0.012, side + Math.cos(a) * 0.0134, 0.03 + Math.sin(a) * 0.0134, lz + 0.0355, 0, 0, a); }
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; box(g, black, 0.0026, 0.006, 0.0036, side + Math.cos(a) * (hr - 0.0012), 0.03 + Math.sin(a) * (hr - 0.0012), nose - 0.0034, 0, 0, a); }
    turned(g, rubber, [[lz + 0.044, 0.0088], [lz + 0.047, 0.0078], [lz + 0.0475, 0]], side, 0.03, 20);
    disc(g, lens, hr - 0.0022, side, 0.03, nose + 0.0018, false, 28);
  }

  // Foregrip.
  const hz = f.hand;
  const under = l.gun === 'launcher' ? -0.04 : l.gun === 'shotgun' ? -0.01 : l.gun === 'lmg' ? -0.008 : 0;
  const handRest = leftGrip(l);
  if (l.grip === 'vertical') {
    // Vertical grip on a rail clamp: a tapered, rounded post with ribs all round and a flared foot.
    const top = 0.004 + under;
    box(g, p.metal, 0.027, 0.014, 0.042, 0, top, hz);
    for (const sx of [-1, 1]) bolt(g, p, sx * 0.0135, top, hz - 0.012, 0.0034, sx);
    const post = turned(g, p.furniture, [[-0.082, 0], [-0.082, 0.0135], [-0.0795, 0.0162], [-0.074, 0.0162], [-0.068, 0.0145], [-0.03, 0.0148], [-0.008, 0.0165], [-0.004, 0.0165], [-0.004, 0]], 0, 0, 30);
    post.rotation.x = 0;
    post.position.set(0, under, hz);
    post.scale.set(0.92, 1, 1.12);
    for (let i = 0; i < 9; i++) {
      const y = -0.0165 - i * 0.0056, r = 0.0156 - Math.min(i, 4) * 0.00028;
      const rib = turned(g, p.furnitureDark, [[-0.0014, r - 0.001], [-0.0008, r + 0.0002], [0.0008, r + 0.0002], [0.0014, r - 0.001]], 0, 0, 30);
      rib.rotation.x = 0;
      rib.position.set(0, y + under, hz);
      rib.scale.set(0.92, 1, 1.12);
    }
  } else if (l.grip === 'angled') {
    // Swept-back hand stop, its front face scooped and ribbed.
    profile(g, p.furniture, [[hz - 0.018, 0.01 + under], [hz + 0.076, 0.01 + under], [hz + 0.078, 0.004 + under], ['q', hz + 0.045, 0.0 + under, hz + 0.022, -0.022 + under], ['q', hz + 0.006, -0.036 + under, hz - 0.006, -0.036 + under], ['q', hz - 0.016, -0.034 + under, hz - 0.016, -0.022 + under]], 0.029, 0, 0.0075, [[[hz + 0.0, 0.002 + under], [hz + 0.034, 0.002 + under], ['q', hz + 0.018, -0.008 + under, hz + 0.004, -0.018 + under], ['q', hz - 0.002, -0.018 + under, hz - 0.002, -0.01 + under]]]);
    for (let i = 0; i < 5; i++) box(g, p.furnitureDark, 0.02, 0.0026, 0.0026, 0, -0.031 + i * 0.0058 + under, hz + 0.0085 + i * 0.0068, -0.75);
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

/** Strip a geometry down to what every piece shares (position, normal, uv, and a finished gun's own look), unindexed, so pieces merge. */
function mergeable(g: BufferGeometry): BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g;
  for (const name of Object.keys(out.attributes)) if (!['position', 'normal', 'uv', 'gCol', 'gSurf'].includes(name)) out.deleteAttribute(name);
  return out;
}

/**
 * Merge every mesh under `root` (but not under any of `skip`) into one mesh
 * per material, keeping their places relative to `root`. Turns the rifle's
 * hundred-odd boxes into a dozen draw calls. `drop`: leave out meshes in
 * these materials altogether. `oneSkin`: put every solid lit piece into the
 * gun's one material, so it's a single draw.
 */
export function mergeByMaterial(root: Object3D, skip: Object3D[] = [], drop: Material[] = [], oneSkin = false): void {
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
    let mat = o.material as Material;
    if (oneSkin && skinnable(mat)) {
      inOneSkin(geo, mat);
      mat = gunSkin;
    }
    const list = byMat.get(mat) ?? [];
    list.push(geo);
    byMat.set(mat, list);
  });
  for (const m of old) {
    m.removeFromParent();
    (m.geometry as BufferGeometry).dispose();
  }
  for (const [material, geos] of byMat) {
    const m = new Mesh(unshaded(mergeGeometries(geos)!), material);
    m.castShadow = true;
    root.add(m);
  }
}

/** Bake the shading into a merged rifle: the gun and its magazine shade each other, and the left hand only itself. */
function shadeRifle(r: RifleParts): void {
  const meshes = (o: Object3D | null): Mesh[] => (o ? o.children.filter((c): c is Mesh => c instanceof Mesh && c.material instanceof MeshStandardMaterial && !c.material.transparent) : []);
  const gun = [...meshes(r.group), ...meshes(r.mag)];
  bakeShade(r.group, gun, gun, 0.04);
  if (r.leftHand) bakeShade(r.leftHand, meshes(r.leftHand), meshes(r.leftHand), 0.06);
}

/** A loose magazine for the Armoury's bench. */
export function looseMag(l: Loadout): Group {
  return magazine(l, paintFor(l.finish));
}

/** The rifle on show in the Armoury: no hands, merged and shaded. */
export function showRifle(l: Loadout): Group {
  const r = buildRifle(l);
  mergeByMaterial(r.group, [r.mag], [], true);
  mergeByMaterial(r.mag, [], [], true);
  shadeRifle(r);
  return r.group;
}

/** The first-person rifle: merged for speed, with the magazine and left hand left separate to animate. */
export function viewRifle(l: Loadout): RifleParts {
  const r = buildRifle(l, true);
  const skip = [r.mag, ...(r.leftHand ? [r.leftHand] : [])];
  mergeByMaterial(r.group, skip, [], true);
  mergeByMaterial(r.mag, [], [], true);
  if (r.leftHand) mergeByMaterial(r.leftHand, [], [], true);
  shadeRifle(r);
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
    fine = false;
    src = buildRifle(l, false).group;
    fine = true;
    mergeByMaterial(src, [], [...Object.values(RETICLE_MATS).flat(), glass, whiteDot], true);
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
