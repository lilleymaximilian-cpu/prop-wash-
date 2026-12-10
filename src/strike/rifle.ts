import {
  BoxGeometry,
  CircleGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  TorusGeometry,
  type BufferGeometry,
  type Material,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/*
 * An AR-15-pattern carbine, built to look the business up close: an anodised
 * black receiver set, a tungsten-grey free-float M-LOK handguard with a full
 * top rail, flat-dark-earth polymer furniture (magazine, grip, stock, foregrip),
 * a bronze muzzle brake, a holographic sight with a glowing red ring-and-dot
 * reticle, a laser unit on the rail and a weapon light on the side. No makers'
 * markings: it's generic.
 *
 * Model space, metres: the trigger is at the origin, the muzzle points along
 * −Z, +Y is up and +X is the right-hand side. Points of interest (muzzle,
 * ejection port, laser emitter, the reticle) are empty Object3Ds on the group.
 */

const black = new MeshStandardMaterial({ color: 0x1d1e21, metalness: 0.35, roughness: 0.42 });
const tungsten = new MeshStandardMaterial({ color: 0x444a50, metalness: 0.4, roughness: 0.38 });
const fde = new MeshStandardMaterial({ color: 0x9a8461, metalness: 0.02, roughness: 0.85 });
const fdeDark = new MeshStandardMaterial({ color: 0x7d6a4c, metalness: 0.02, roughness: 0.9 });
const rubber = new MeshStandardMaterial({ color: 0x121212, metalness: 0, roughness: 0.95 });
const bronze = new MeshStandardMaterial({ color: 0x8a6634, metalness: 0.6, roughness: 0.32 });
const brass = new MeshStandardMaterial({ color: 0xc9a24a, metalness: 0.6, roughness: 0.3 });
const gold = new MeshStandardMaterial({ color: 0xc19a3e, metalness: 0.6, roughness: 0.3 });
const slot = new MeshStandardMaterial({ color: 0x08090a, metalness: 0, roughness: 1 });
const glass = new MeshStandardMaterial({ color: 0x7fb6d8, metalness: 0, roughness: 0.05, transparent: true, opacity: 0.18, depthWrite: false });
const reticle = new MeshBasicMaterial({ color: 0xff2a2a, toneMapped: false });
const lens = new MeshBasicMaterial({ color: 0xfff3d0, toneMapped: false });
const laserLens = new MeshBasicMaterial({ color: 0x55ff7a, toneMapped: false });
const glove = new MeshStandardMaterial({ color: 0x8a8170, metalness: 0, roughness: 0.9 });
const sleeve = new MeshStandardMaterial({ color: 0x6b7356, metalness: 0, roughness: 0.9 });

/** Points on the rifle the game needs, in model space. */
export interface RifleParts {
  group: Group;
  muzzle: Object3D;
  port: Object3D;
  laser: Object3D;
  /** Centre of the holographic window: put the eye behind this to aim down the sight. */
  sight: Object3D;
  /** The magazine, which drops out and goes back in when reloading. */
  mag: Group;
}

/** Height of the sight's reticle above the trigger, and how far behind it your eye sits on the stock (m). */
export const SIGHT_Y = 0.122;
/** Muzzle, ejection port and laser emitter in model space (as on the parts below). */
export const MUZZLE_AT = [0, 0.03, -0.71] as const;
export const PORT_AT = [0.03, 0.036, 0] as const;
export const LASER_AT = [0.009, 0.086, -0.471] as const;
export const EYE_BEHIND = 0.17;

function box(g: Object3D, mat: Material, w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): Mesh {
  const m = new Mesh(new BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  g.add(m);
  return m;
}

/** A cylinder lying along Z. */
function tube(g: Object3D, mat: Material, r: number, len: number, x: number, y: number, z: number, sides = 14, r2 = r): Mesh {
  const m = new Mesh(new CylinderGeometry(r, r2, len, sides), mat);
  m.rotation.x = Math.PI / 2;
  m.position.set(x, y, z);
  m.castShadow = true;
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

/**
 * Build the rifle. `hands`: add gloved hands and sleeves on the grip and
 * foregrip, for the first-person view.
 */
export function buildRifle(hands = false): RifleParts {
  const g = new Group();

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

  // Thirty-round magazine, curving forward, with a black base plate and grip ribs.
  const mag = new Group();
  box(mag, fde, 0.026, 0.1, 0.066, 0, -0.06, 0);
  box(mag, fde, 0.026, 0.1, 0.066, 0, -0.15, -0.016, 0.25);
  box(mag, black, 0.03, 0.012, 0.074, 0, -0.205, -0.03, 0.25);
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) box(mag, fdeDark, 0.003, 0.006, 0.05, s * 0.0135, -0.08 - i * 0.022, -0.004 - i * 0.004, 0.1 + i * 0.04);
  mag.position.set(0, -0.03, -0.06);
  g.add(mag);

  // Pistol grip with texture bands; buffer tube; adjustable stock with a cheek riser and rubber pad.
  box(g, fde, 0.032, 0.11, 0.046, 0, -0.08, 0.078, -0.35);
  for (let i = 0; i < 4; i++) box(g, fdeDark, 0.034, 0.006, 0.03, 0, -0.06 - i * 0.022, 0.08 + i * 0.008, -0.35);
  box(g, fde, 0.03, 0.01, 0.05, 0, -0.135, 0.098, -0.35); // base cap
  tube(g, black, 0.016, 0.17, 0, 0.034, 0.185);
  box(g, fde, 0.046, 0.075, 0.14, 0, 0.022, 0.245);
  box(g, fde, 0.032, 0.022, 0.12, 0, 0.068, 0.24);
  box(g, fde, 0.034, 0.06, 0.05, 0, -0.035, 0.29);
  box(g, rubber, 0.048, 0.13, 0.024, 0, 0.0, 0.322);
  box(g, black, 0.01, 0.012, 0.03, 0, -0.022, 0.2); // adjustment lever
  tube(g, black, 0.006, 0.012, -0.026, 0.022, 0.28, 8); // sling swivel

  // Free-float octagonal M-LOK handguard, with its top rail, slots and an end ring.
  const hg = tube(g, tungsten, 0.028, 0.36, 0, 0.03, -0.33, 8);
  hg.rotation.z = Math.PI / 8;
  rail(g, black, 0.063, -0.505, -0.155);
  for (const z of [-0.21, -0.27, -0.33, -0.39, -0.45]) {
    for (const s of [-1, 1]) box(g, slot, 0.003, 0.008, 0.032, s * 0.0268, 0.03, z);
    box(g, slot, 0.008, 0.003, 0.032, 0, 0.003, z);
    for (const s of [-1, 1]) box(g, slot, 0.003, 0.008, 0.032, s * 0.0195, 0.0105, z, 0, 0, s * Math.PI / 4);
  }
  tube(g, black, 0.03, 0.012, 0, 0.03, -0.508, 8);

  // Barrel, then the muzzle brake with its ports.
  tube(g, black, 0.0095, 0.14, 0, 0.03, -0.58, 12);
  tube(g, bronze, 0.0145, 0.065, 0, 0.03, -0.675, 14);
  for (let i = 0; i < 3; i++) {
    for (const s of [-1, 1]) box(g, slot, 0.004, 0.008, 0.009, s * 0.0135, 0.03, -0.655 - i * 0.017);
    box(g, slot, 0.012, 0.003, 0.009, 0, 0.0445, -0.655 - i * 0.017);
  }
  const muzzle = point(g, ...MUZZLE_AT);

  // Holographic sight: a mount on the rail, a hooded window, glass and the red reticle.
  box(g, black, 0.034, 0.018, 0.075, 0, 0.081, -0.035);
  box(g, black, 0.05, 0.007, 0.08, 0, 0.152, -0.035); // hood
  for (const s of [-1, 1]) {
    box(g, black, 0.007, 0.062, 0.08, s * 0.0255, 0.121, -0.035);
    box(g, black, 0.004, 0.01, 0.012, s * 0.03, 0.11, -0.01); // buttons
  }
  box(g, black, 0.05, 0.004, 0.08, 0, 0.09, -0.035); // window sill
  box(g, glass, 0.044, 0.056, 0.002, 0, SIGHT_Y, -0.074);
  box(g, glass, 0.044, 0.056, 0.002, 0, SIGHT_Y, 0.004);
  const ring = new Mesh(new TorusGeometry(0.0085, 0.0005, 6, 32), reticle);
  ring.position.set(0, SIGHT_Y, -0.07);
  g.add(ring);
  const dot = new Mesh(new CircleGeometry(0.0011, 12), reticle);
  dot.position.set(0, SIGHT_Y, -0.0695);
  g.add(dot);
  for (const [x, y] of [[0, 1], [0, -1], [1, 0], [-1, 0]] as const) {
    const tick = new Mesh(new BoxGeometry(x ? 0.003 : 0.0008, y ? 0.003 : 0.0008, 0.0005), reticle);
    tick.position.set(x * 0.0105, SIGHT_Y + y * 0.0105, -0.0698);
    g.add(tick);
  }
  const sight = point(g, 0, SIGHT_Y, -0.035);

  // Flip-up iron sights, folded flat.
  box(g, black, 0.02, 0.012, 0.032, 0, 0.078, 0.085);
  box(g, black, 0.018, 0.012, 0.03, 0, 0.074, -0.485);

  // Laser unit on the front of the rail; a weapon light on the right side.
  box(g, fde, 0.036, 0.03, 0.078, 0, 0.084, -0.43);
  box(g, fdeDark, 0.03, 0.004, 0.05, 0, 0.1, -0.43);
  const laserLensMesh = new Mesh(new CircleGeometry(0.004, 10), laserLens);
  laserLensMesh.position.set(0.009, 0.086, -0.4695);
  laserLensMesh.rotation.y = Math.PI;
  g.add(laserLensMesh);
  box(g, slot, 0.008, 0.008, 0.002, -0.009, 0.086, -0.4695);
  const laser = point(g, ...LASER_AT);
  box(g, black, 0.012, 0.02, 0.03, 0.031, 0.03, -0.44);
  tube(g, black, 0.012, 0.11, 0.046, 0.03, -0.44);
  tube(g, black, 0.016, 0.022, 0.046, 0.03, -0.505);
  const light = new Mesh(new CircleGeometry(0.013, 16), lens);
  light.position.set(0.046, 0.03, -0.5165);
  light.rotation.y = Math.PI;
  g.add(light);
  box(g, rubber, 0.006, 0.014, 0.03, 0.03, 0.006, -0.3); // pressure pad

  // Vertical foregrip.
  box(g, fde, 0.028, 0.075, 0.032, 0, -0.03, -0.34);
  box(g, fdeDark, 0.03, 0.008, 0.034, 0, -0.07, -0.34);

  const port = point(g, ...PORT_AT);

  if (hands) {
    // Right hand round the grip, finger on the trigger; left hand on the foregrip; sleeves back to the camera.
    box(g, glove, 0.05, 0.075, 0.065, 0.004, -0.075, 0.08, -0.35);
    box(g, glove, 0.012, 0.012, 0.05, -0.012, -0.04, 0.035); // trigger finger
    box(g, sleeve, 0.08, 0.085, 0.32, 0.05, -0.15, 0.27, 0.35, -0.12);
    box(g, glove, 0.05, 0.06, 0.07, -0.004, -0.045, -0.34);
    box(g, glove, 0.02, 0.02, 0.07, -0.022, 0.02, -0.32); // thumb over the handguard
    box(g, sleeve, 0.08, 0.085, 0.36, -0.09, -0.12, -0.2, 0.25, 0.42);
  }

  g.traverse((o) => {
    if (o instanceof Mesh) o.receiveShadow = !hands;
  });
  return { group: g, muzzle, port, laser, sight, mag };
}

/** Free a rifle's geometries (the materials are shared). */
export function disposeRifle(r: RifleParts): void {
  r.group.traverse((o) => {
    if (o instanceof Mesh) (o.geometry as BufferGeometry).dispose();
  });
}

let baked: { geometry: BufferGeometry; material: Material }[] | null = null;

/**
 * The rifle for the third-person body and other players' pilots: the same
 * model with each material's pieces merged into one mesh (a handful of draw
 * calls instead of a hundred). The geometry is shared by every copy.
 */
export function bakedRifle(): Group {
  if (!baked) {
    const r = buildRifle(false);
    r.group.updateMatrixWorld(true);
    const byMat = new Map<Material, BufferGeometry[]>();
    r.group.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      const geo = (o.geometry as BufferGeometry).clone().applyMatrix4(o.matrixWorld);
      // The reticle is too small to see from outside; the glass would sort badly.
      if (o.material === reticle || o.material === glass) return;
      const list = byMat.get(o.material as Material) ?? [];
      list.push(geo.index ? geo.toNonIndexed() : geo);
      byMat.set(o.material as Material, list);
    });
    disposeRifle(r);
    baked = [...byMat].map(([material, geos]) => {
      for (const g of geos) for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
      return { geometry: mergeGeometries(geos)!, material };
    });
  }
  const g = new Group();
  for (const b of baked) {
    const m = new Mesh(b.geometry, b.material);
    m.castShadow = true;
    g.add(m);
  }
  return g;
}

/** Strip a geometry down to what every piece shares (position, normal, uv), unindexed, so pieces merge. */
function mergeable(g: BufferGeometry): BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g;
  for (const name of Object.keys(out.attributes)) if (!['position', 'normal', 'uv'].includes(name)) out.deleteAttribute(name);
  return out;
}

/**
 * Merge every mesh under `root` (but not under `skip`) into one mesh per
 * material, keeping their places relative to `root`. Turns the viewmodel's
 * hundred-odd boxes into a dozen draw calls.
 */
export function mergeByMaterial(root: Object3D, skip?: Object3D): void {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const byMat = new Map<Material, BufferGeometry[]>();
  const old: Mesh[] = [];
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    for (let a: Object3D | null = o; a && a !== root; a = a.parent) if (a === skip) return;
    const geo = mergeable((o.geometry as BufferGeometry).clone().applyMatrix4(o.matrixWorld.clone().premultiply(inv)));
    const list = byMat.get(o.material as Material) ?? [];
    list.push(geo);
    byMat.set(o.material as Material, list);
    old.push(o);
  });
  for (const m of old) {
    m.removeFromParent();
    (m.geometry as BufferGeometry).dispose();
  }
  for (const [material, geos] of byMat) root.add(new Mesh(mergeGeometries(geos)!, material));
}
