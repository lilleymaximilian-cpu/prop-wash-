import {
  BoxGeometry,
  CircleGeometry,
  CylinderGeometry,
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
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FINISHES, loadoutKey, MAGS, OPTICS, type FinishId, type Loadout } from './loadout';

/*
 * An AR-15-pattern carbine, built to look the business up close, set up as
 * chosen in the Armoury (strike/loadout.ts): one of five sights (holographic,
 * micro red dot, 3× prism scope, 6× long scope or iron sights), a muzzle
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
      metal: new MeshStandardMaterial({ color: f.metal, metalness: 0.35, roughness: 0.42 }),
      guard: new MeshStandardMaterial({ color: f.guard, metalness: 0.4, roughness: 0.38 }),
      furniture: new MeshStandardMaterial({ color: f.colour, metalness: 0.02, roughness: 0.85 }),
      furnitureDark: new MeshStandardMaterial({ color: f.dark, metalness: 0.02, roughness: 0.9 }),
    };
    paints.set(id, p);
  }
  return p;
}

const rubber = new MeshStandardMaterial({ color: 0x121212, metalness: 0, roughness: 0.95 });
const bronze = new MeshStandardMaterial({ color: 0x8a6634, metalness: 0.6, roughness: 0.32 });
const brass = new MeshStandardMaterial({ color: 0xc9a24a, metalness: 0.6, roughness: 0.3 });
const gold = new MeshStandardMaterial({ color: 0xc19a3e, metalness: 0.6, roughness: 0.3 });
const slot = new MeshStandardMaterial({ color: 0x08090a, metalness: 0, roughness: 1 });
const can = new MeshStandardMaterial({ color: 0x2b2d30, metalness: 0.5, roughness: 0.5 });
const optic = new MeshStandardMaterial({ color: 0x18191b, metalness: 0.45, roughness: 0.35 });
/** Inside of an open sight tube, seen when looking through it. */
const opticInner = new MeshStandardMaterial({ color: 0x0c0c0d, metalness: 0.3, roughness: 0.6, side: DoubleSide });
const opticGrey = new MeshStandardMaterial({ color: 0x3a3d42, metalness: 0.5, roughness: 0.35 });
/** Sight glass: barely tinted, with a faint blue coating, so the view through it stays clear. */
const glass = new MeshStandardMaterial({ color: 0x9fd0ff, metalness: 0.2, roughness: 0.02, transparent: true, opacity: 0.07, depthWrite: false });
const scopeLens = new MeshStandardMaterial({ color: 0x2a5a8a, metalness: 0.6, roughness: 0.05, transparent: true, opacity: 0.55, depthWrite: false });
const reticle = new MeshBasicMaterial({ color: 0xff2020, toneMapped: false });
const reticleGlow = new MeshBasicMaterial({ color: 0xff3030, toneMapped: false, transparent: true, opacity: 0.28, depthWrite: false });
const lens = new MeshBasicMaterial({ color: 0xfff3d0, toneMapped: false });
const laserLens = new MeshBasicMaterial({ color: 0x55ff7a, toneMapped: false });
const glove = new MeshStandardMaterial({ color: 0x8a8170, metalness: 0, roughness: 0.9 });
const sleeve = new MeshStandardMaterial({ color: 0x6b7356, metalness: 0, roughness: 0.9 });
const whiteDot = new MeshBasicMaterial({ color: 0xd8ffd0, toneMapped: false });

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

/** Ejection port and laser emitter, model space (the muzzle depends on the muzzle device: see muzzleAt). */
export const PORT_AT = [0.03, 0.036, 0] as const;
export const LASER_AT = [0.009, 0.086, -0.471] as const;
/** Where rounds leave the rifle for each muzzle device. */
export function muzzleAt(l: Loadout): [number, number, number] {
  return [0, 0.03, l.muzzle === 'suppressor' ? -0.83 : l.muzzle === 'flash' ? -0.7 : -0.71];
}

function box(g: Object3D, mat: Material, w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): Mesh {
  const m = new Mesh(new BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  g.add(m);
  return m;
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
  box(g, optic, 0.038, 0.012, 0.09, 0, 0.09, -0.03); // body under the window
  box(g, optic, 0.03, 0.014, 0.03, 0, 0.09, 0.022); // battery box at the back, kept low
  box(g, opticGrey, 0.024, 0.003, 0.024, 0, 0.0975, 0.022); // battery cap
  for (const s of [-1, 1]) box(g, opticGrey, 0.006, 0.005, 0.005, s * 0.009, 0.09, 0.039); // buttons on the back
  // The hood: thin side walls and a roof, with wings standing off the sides.
  const top = y + 0.027;
  box(g, optic, 0.058, 0.0045, 0.074, 0, top, -0.035);
  for (const s of [-1, 1]) {
    box(g, optic, 0.004, top - 0.096, 0.074, s * 0.027, (top + 0.096) / 2, -0.035);
    box(g, optic, 0.004, 0.03, 0.05, s * 0.032, y + 0.004, -0.04, 0, 0, s * -0.12); // wings
  }
  box(g, optic, 0.058, 0.004, 0.006, 0, 0.098, -0.071); // front sill
  // Two panes, the front one with a faint blue-green coating.
  box(g, glass, 0.05, top - 0.1, 0.0015, 0, (top + 0.1) / 2, -0.07);
  box(g, glass, 0.05, top - 0.1, 0.0015, 0, (top + 0.1) / 2, 0.0);
  // Reticle on the front pane: ring, centre dot, ticks, and a soft glow behind each.
  const ring = new Mesh(new TorusGeometry(0.0095, 0.00055, 6, 40), reticle);
  ring.position.set(0, y, -0.0685);
  g.add(ring);
  const halo = new Mesh(new RingGeometry(0.0084, 0.0106, 40), reticleGlow);
  halo.position.set(0, y, -0.0688);
  g.add(halo);
  disc(g, reticle, 0.00085, 0, y, -0.0684, true, 12);
  disc(g, reticleGlow, 0.0022, 0, y, -0.0687, true, 16);
  for (const [x, yy] of [[0, 1], [0, -1], [1, 0], [-1, 0]] as const) {
    box(g, reticle, x ? 0.0028 : 0.0007, yy ? 0.0028 : 0.0007, 0.0004, x * 0.0118, y + yy * 0.0118, -0.0685);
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
  disc(g, reticle, 0.0009, 0, y, -0.057, true, 12);
  disc(g, reticleGlow, 0.0024, 0, y, -0.0572, true, 16);
}

/** A tube scope (3× prism or 6× long): rings or a block mount, bells, turrets. */
function scope(g: Group, y: number, long: boolean): void {
  const len = long ? 0.3 : 0.15;
  const r = long ? 0.0135 : 0.016;
  const front = long ? -0.24 : -0.12;
  const zc = front + len / 2;
  if (long) {
    for (const z of [-0.12, 0.0]) {
      clamp(g, optic, z, 0.025);
      box(g, optic, 0.02, y - 0.09, 0.02, 0, (y + 0.084) / 2, z);
      tube(g, optic, r + 0.004, 0.02, 0, y, z, 18);
    }
  } else {
    clamp(g, optic, -0.05, 0.09);
    box(g, optic, 0.034, y - 0.096, 0.09, 0, (y + 0.088) / 2, -0.05);
  }
  tube(g, optic, r, len, 0, y, zc, 20);
  // Objective bell, front: wider, with a sunshade.
  const ob = long ? 0.022 : 0.021;
  tube(g, optic, ob, 0.06, 0, y, front - 0.03, 22, r);
  tube(g, optic, ob, 0.02, 0, y, front - 0.07, 22);
  disc(g, scopeLens, ob - 0.002, 0, y, front - 0.075, false, 22);
  // Eyepiece, back.
  const back = front + len;
  tube(g, optic, r, 0.03, 0, y, back + 0.015, 20, 0.019);
  tube(g, rubber, 0.0195, 0.012, 0, y, back + 0.036, 20);
  disc(g, scopeLens, 0.016, 0, y, back + 0.0425, true, 20);
  // Turrets.
  tube(g, opticGrey, 0.009, 0.014, 0, y + r + 0.006, zc, 14).rotation.set(0, 0, 0);
  tube(g, opticGrey, 0.009, 0.014, r + 0.006, y, zc, 14).rotation.set(0, 0, Math.PI / 2);
  if (long) tube(g, opticGrey, 0.007, 0.012, -r - 0.005, y, zc, 12).rotation.set(0, 0, Math.PI / 2);
  else {
    // The prism scope's backup red dot on top, and its glowing fibre strip.
    box(g, optic, 0.022, 0.018, 0.03, 0, y + r + 0.012, zc - 0.01);
    box(g, reticleGlow, 0.004, 0.003, 0.05, 0, y + r + 0.002, zc + 0.03);
  }
}

/** Flip-up iron sights, raised: an aperture at the back and a post between wings at the front. */
function irons(g: Group, y: number): void {
  box(g, optic, 0.022, 0.012, 0.03, 0, 0.078, 0.085);
  for (const s of [-1, 1]) box(g, optic, 0.004, y - 0.078, 0.01, s * 0.0105, (y + 0.078) / 2, 0.085);
  const ring = new Mesh(new TorusGeometry(0.0068, 0.0016, 8, 24), optic);
  ring.position.set(0, y, 0.085);
  g.add(ring);
  box(g, optic, 0.02, 0.012, 0.03, 0, 0.074, -0.485);
  for (const s of [-1, 1]) box(g, optic, 0.003, y - 0.07, 0.012, s * 0.008, (y + 0.07) / 2 + 0.002, -0.485);
  box(g, optic, 0.0025, y - 0.074, 0.003, 0, (y + 0.074) / 2, -0.485); // front post
  disc(g, whiteDot, 0.0009, 0, y - 0.001, -0.483, true, 8);
}

/** The magazine (a separate group so it can be dropped and swapped). */
function magazine(l: Loadout, p: Paint): Group {
  const mag = new Group();
  if (l.mag === 'drum') {
    box(mag, p.furniture, 0.026, 0.07, 0.066, 0, -0.045, 0);
    const drum = tube(mag, p.furniture, 0.07, 0.07, 0, -0.14, 0.0, 28);
    drum.rotation.set(0, 0, Math.PI / 2);
    for (const s of [-1, 1]) {
      const cap = tube(mag, p.furnitureDark, 0.055, 0.004, s * 0.036, -0.14, 0, 24);
      cap.rotation.set(0, 0, Math.PI / 2);
      const hub = tube(mag, p.metal, 0.012, 0.006, s * 0.039, -0.14, 0, 12);
      hub.rotation.set(0, 0, Math.PI / 2);
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      box(mag, p.furnitureDark, 0.074, 0.006, 0.02, 0, -0.14 + Math.sin(a) * 0.069, Math.cos(a) * 0.069, a);
    }
  } else {
    const long = l.mag === 'extended' ? 1.33 : 1;
    box(mag, p.furniture, 0.026, 0.1, 0.066, 0, -0.06, 0);
    box(mag, p.furniture, 0.026, 0.1 * long, 0.066, 0, -0.105 - 0.045 * long, -0.016 * long, 0.25);
    const end = -0.105 - 0.095 * long;
    box(mag, p.metal, 0.03, 0.012, 0.074, 0, end, -0.03 * long, 0.25);
    for (let i = 0; i < Math.round(4 * long); i++) {
      for (const s of [-1, 1]) box(mag, p.furnitureDark, 0.003, 0.006, 0.05, s * 0.0135, -0.08 - i * 0.022, -0.004 - i * 0.004, 0.1 + i * 0.04);
    }
  }
  return mag;
}

/** The muzzle device at the end of the barrel. */
function muzzleDevice(g: Group, l: Loadout, p: Paint): void {
  if (l.muzzle === 'suppressor') {
    tube(g, can, 0.019, 0.2, 0, 0.03, -0.73, 20);
    tube(g, p.metal, 0.0205, 0.014, 0, 0.03, -0.637, 20); // mount
    tube(g, p.metal, 0.0205, 0.01, 0, 0.03, -0.825, 20); // end cap
    for (let i = 0; i < 5; i++) tube(g, slot, 0.0193, 0.002, 0, 0.03, -0.67 - i * 0.03, 20);
    disc(g, slot, 0.006, 0, 0.03, -0.8305, false, 12);
  } else if (l.muzzle === 'flash') {
    tube(g, p.metal, 0.011, 0.055, 0, 0.03, -0.675, 12);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      box(g, slot, 0.003, 0.003, 0.03, Math.cos(a) * 0.0105, 0.03 + Math.sin(a) * 0.0105, -0.685, 0, 0, a);
    }
  } else {
    tube(g, bronze, 0.0145, 0.065, 0, 0.03, -0.675, 14);
    for (let i = 0; i < 3; i++) {
      for (const s of [-1, 1]) box(g, slot, 0.004, 0.008, 0.009, s * 0.0135, 0.03, -0.655 - i * 0.017);
      box(g, slot, 0.012, 0.003, 0.009, 0, 0.0445, -0.655 - i * 0.017);
    }
  }
}

/**
 * Build the rifle as set up in `l`. `hands`: add gloved hands and sleeves for
 * the first-person view (the left hand as its own group, to move for reloads).
 */
export function buildRifle(l: Loadout, hands = false): RifleParts {
  const g = new Group();
  const p = paintFor(l.finish);
  const black = p.metal;
  const sightY = OPTICS[l.optic].y;

  // Upper receiver, ejection port with the brass of the bolt showing, forward assist, charging handle.
  box(g, black, 0.05, 0.054, 0.25, 0, 0.034, -0.02);
  box(g, black, 0.044, 0.02, 0.05, 0, 0.012, -0.12); // receiver front under the rail
  box(g, slot, 0.004, 0.018, 0.058, 0.0255, 0.036, 0.0);
  box(g, brass, 0.003, 0.011, 0.04, 0.0262, 0.036, 0.0);
  box(g, black, 0.002, 0.02, 0.062, 0.027, 0.022, 0.0, 0.35); // dust cover, open
  tube(g, black, 0.008, 0.03, 0.03, 0.048, 0.07, 10);
  box(g, black, 0.042, 0.009, 0.035, 0, 0.06, 0.115);
  box(g, black, 0.012, 0.008, 0.014, -0.022, 0.06, 0.125); // latch
  rail(g, black, 0.067, -0.14, 0.1);

  // Lower receiver, magwell, trigger guard, gold trigger, safety and controls.
  box(g, black, 0.046, 0.048, 0.2, 0, -0.012, 0.0);
  box(g, black, 0.05, 0.065, 0.085, 0, -0.04, -0.06);
  box(g, black, 0.007, 0.006, 0.075, 0, -0.055, 0.03);
  box(g, black, 0.007, 0.028, 0.006, 0, -0.043, 0.066);
  box(g, gold, 0.006, 0.026, 0.006, 0, -0.04, 0.022, -0.2);
  box(g, gold, 0.003, 0.01, 0.016, -0.0245, 0.005, 0.045); // safety selector
  box(g, black, 0.004, 0.012, 0.012, 0.025, -0.02, -0.03); // magazine release
  box(g, black, 0.004, 0.02, 0.012, -0.025, 0.0, -0.03); // bolt catch

  const mag = magazine(l, p);
  const magRest = new Vector3(0, -0.03, -0.06);
  mag.position.copy(magRest);
  g.add(mag);

  // Pistol grip with texture bands; buffer tube; adjustable stock with a cheek riser and rubber pad.
  box(g, p.furniture, 0.032, 0.11, 0.046, 0, -0.08, 0.078, -0.35);
  for (let i = 0; i < 4; i++) box(g, p.furnitureDark, 0.034, 0.006, 0.03, 0, -0.06 - i * 0.022, 0.08 + i * 0.008, -0.35);
  box(g, p.furniture, 0.03, 0.01, 0.05, 0, -0.135, 0.098, -0.35); // base cap
  tube(g, black, 0.016, 0.17, 0, 0.034, 0.185);
  box(g, p.furniture, 0.046, 0.075, 0.14, 0, 0.022, 0.245);
  box(g, p.furniture, 0.032, 0.022, 0.12, 0, 0.068, 0.24);
  box(g, p.furniture, 0.034, 0.06, 0.05, 0, -0.035, 0.29);
  box(g, rubber, 0.048, 0.13, 0.024, 0, 0.0, 0.322);
  box(g, black, 0.01, 0.012, 0.03, 0, -0.022, 0.2); // adjustment lever
  tube(g, black, 0.006, 0.012, -0.026, 0.022, 0.28, 8); // sling swivel

  // Free-float octagonal M-LOK handguard, with its top rail, slots and an end ring.
  const hg = tube(g, p.guard, 0.028, 0.36, 0, 0.03, -0.33, 8);
  hg.rotation.z = Math.PI / 8;
  rail(g, black, 0.063, -0.505, -0.155);
  for (const z of [-0.21, -0.27, -0.33, -0.39, -0.45]) {
    for (const s of [-1, 1]) box(g, slot, 0.003, 0.008, 0.032, s * 0.0268, 0.03, z);
    box(g, slot, 0.008, 0.003, 0.032, 0, 0.003, z);
    for (const s of [-1, 1]) box(g, slot, 0.003, 0.008, 0.032, s * 0.0195, 0.0105, z, 0, 0, s * Math.PI / 4);
  }
  tube(g, black, 0.03, 0.012, 0, 0.03, -0.508, 8);

  // Barrel, then the muzzle device.
  tube(g, black, 0.0095, 0.14, 0, 0.03, -0.58, 12);
  muzzleDevice(g, l, p);
  const muzzle = point(g, ...muzzleAt(l));

  // The sight.
  if (l.optic === 'holo') holoSight(g, sightY);
  else if (l.optic === 'reddot') redDot(g, sightY);
  else if (l.optic === 'acog') scope(g, sightY, false);
  else if (l.optic === 'sniper') scope(g, sightY, true);
  if (l.optic === 'irons') irons(g, sightY);
  else {
    // Backup irons folded flat.
    box(g, black, 0.02, 0.012, 0.032, 0, 0.078, 0.085);
    box(g, black, 0.018, 0.012, 0.03, 0, 0.074, -0.485);
  }
  const sight = point(g, 0, sightY, -0.035);

  // Laser unit on the front of the rail; a weapon light on the right side.
  box(g, p.furniture, 0.036, 0.03, 0.078, 0, 0.084, -0.43);
  box(g, p.furnitureDark, 0.03, 0.004, 0.05, 0, 0.1, -0.43);
  disc(g, l.laser === 'on' ? laserLens : slot, 0.004, 0.009, 0.086, -0.4695, false, 10);
  box(g, slot, 0.008, 0.008, 0.002, -0.009, 0.086, -0.4695);
  const laser = point(g, ...LASER_AT);
  box(g, black, 0.012, 0.02, 0.03, 0.031, 0.03, -0.44);
  tube(g, black, 0.012, 0.11, 0.046, 0.03, -0.44);
  tube(g, black, 0.016, 0.022, 0.046, 0.03, -0.505);
  disc(g, lens, 0.013, 0.046, 0.03, -0.5165, false, 16);
  box(g, rubber, 0.006, 0.014, 0.03, 0.03, 0.006, -0.3); // pressure pad

  // Foregrip.
  const handRest = new Vector3(-0.004, -0.045, -0.34);
  if (l.grip === 'vertical') {
    box(g, p.furniture, 0.028, 0.075, 0.032, 0, -0.03, -0.34);
    box(g, p.furnitureDark, 0.03, 0.008, 0.034, 0, -0.07, -0.34);
  } else if (l.grip === 'angled') {
    box(g, p.furniture, 0.026, 0.03, 0.09, 0, -0.008, -0.31, -0.5);
    box(g, p.furnitureDark, 0.028, 0.006, 0.05, 0, -0.022, -0.29, -0.5);
    handRest.set(-0.004, -0.03, -0.3);
  } else handRest.set(-0.01, -0.012, -0.36);

  const port = point(g, ...PORT_AT);

  let leftHand: Group | null = null;
  if (hands) {
    // Right hand round the grip, finger on the trigger; sleeve back to the camera.
    box(g, glove, 0.05, 0.075, 0.065, 0.004, -0.075, 0.08, -0.35);
    box(g, glove, 0.012, 0.012, 0.05, -0.012, -0.04, 0.035); // trigger finger
    box(g, sleeve, 0.08, 0.085, 0.32, 0.05, -0.15, 0.27, 0.35, -0.12);
    // Left hand, its own group with its origin at the palm.
    leftHand = new Group();
    box(leftHand, glove, 0.05, 0.06, 0.07, 0, 0, 0);
    box(leftHand, glove, 0.02, 0.02, 0.07, -0.018, 0.065, 0.02); // thumb over the handguard
    box(leftHand, sleeve, 0.08, 0.085, 0.36, -0.086, -0.075, 0.14, 0.25, 0.42);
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
    mergeByMaterial(src, [], [reticle, reticleGlow, glass, whiteDot]);
    baked.set(key, src);
  }
  const g = new Group();
  for (const c of src.children) {
    if (!(c instanceof Mesh)) continue;
    const m = new Mesh(c.geometry, c.material);
    m.castShadow = true;
    g.add(m);
  }
  return { group: g, muzzle: new Vector3(...muzzleAt(l)), port: new Vector3(...PORT_AT), laser: new Vector3(...LASER_AT) };
}

/** Magazine size for a set-up. */
export const magRounds = (l: Loadout): number => MAGS[l.mag].rounds;
