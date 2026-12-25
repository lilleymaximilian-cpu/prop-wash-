import { Box3, Color, Group, Material, Mesh, MeshStandardMaterial, Object3D, Texture, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

/**
 * The supercar's detailed model: "Car Concept" by Eric Chadwick,
 * © 2024 Darmstadt Graphics Group GmbH, CC BY 4.0, from the Khronos glTF
 * Sample Assets (logo plate blanked, slimmed for the game).
 */

/** Car length in the game (the supercar's physics box is 4.7 m long). */
const LENGTH = 4.7;
const WHEELS = ['WheelFrontL', 'WheelFrontR', 'WheelRearL', 'WheelRearR'];

let body: Group | null = null;
let wheelTemplates: { obj: Object3D; x: number; y: number; z: number }[] = [];
const shared: MeshStandardMaterial[] = [];

/** Load the model once at boot. If it fails, the game keeps the simple supercar. */
export async function loadSupercarModel(env: Texture): Promise<void> {
  try {
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${import.meta.env.BASE_URL}models/supercar.glb`);
    const root = new Group();
    const raw = gltf.scene;
    raw.rotation.y = Math.PI; // its front faces +Z; the game's faces −Z
    root.add(raw);
    root.updateMatrixWorld(true);
    // Measure the body without mirrors: use the wheels' spread for length-independent scale.
    const box = new Box3().setFromObject(raw);
    const size = box.getSize(new Vector3());
    const k = LENGTH / Math.max(size.z, 0.01);
    raw.scale.setScalar(k);
    root.updateMatrixWorld(true);
    box.setFromObject(raw);
    const c = box.getCenter(new Vector3());
    raw.position.set(-c.x, -box.min.y, -c.z);
    root.updateMatrixWorld(true);

    const wheels: { obj: Object3D; x: number; y: number; z: number }[] = [];
    for (const name of WHEELS) {
      const w = raw.getObjectByName(name);
      if (!w) continue;
      // The source model has its front wheels steered; straighten every wheel (spin about X only).
      w.quaternion.identity();
      w.updateMatrixWorld(true);
      // Brake calipers don't turn with the wheel: leave them on the body.
      const pad = w.children.find((c) => /BrakePad/.test(c.name));
      if (pad) w.parent?.attach(pad);
      // The wheel node's own origin is its axle (the bounding box isn't centred on it).
      const hub = w.getWorldPosition(new Vector3());
      const pivot = new Group();
      pivot.position.copy(hub);
      root.add(pivot);
      pivot.updateMatrixWorld(true);
      pivot.attach(w); // keeps its look, now centred on the hub
      root.remove(pivot);
      pivot.position.set(0, 0, 0);
      pivot.updateMatrixWorld(true);
      wheels.push({ obj: pivot, x: hub.x, y: hub.y, z: hub.z });
    }
    // Tyres exactly on the ground, and the wheels square (left/right mirrored, axles straight).
    if (wheels.length === 4) {
      const r = wheels.reduce((a, w) => a + new Box3().setFromObject(w.obj).max.y, 0) / 4;
      const lift = wheels.reduce((a, w) => a + w.y, 0) / 4 - r;
      raw.position.y -= lift;
      const fz = (wheels[0]!.z + wheels[1]!.z) / 2;
      const bz = (wheels[2]!.z + wheels[3]!.z) / 2;
      const wx = wheels.reduce((a, w) => a + Math.abs(w.x), 0) / 4;
      for (const [i, w] of wheels.entries()) {
        w.z = i < 2 ? fz : bz;
        w.x = Math.sign(w.x) * wx;
        w.y = r;
      }
    }
    root.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      m.castShadow = true;
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
        const s = mat as MeshStandardMaterial;
        if (s.isMeshStandardMaterial && !shared.includes(s)) {
          s.envMap = env;
          shared.push(s);
        }
      }
    });
    body = root;
    wheelTemplates = wheels;
  } catch (e) {
    console.warn('supercar model failed to load; using the simple one', e);
  }
}

let concept = false;
/** The concept car is only used in Race to Live; everywhere else the supercar is the Prototype. */
export function setConceptOn(on: boolean): void {
  concept = on;
}
export function conceptOn(): boolean {
  return concept && body !== null;
}

export function supercarReady(): boolean {
  return body !== null;
}

/** Dim the car's reflections at night. */
export function setSupercarNight(night: boolean): void {
  for (const m of shared) m.envMapIntensity = night ? 0.15 : 1;
}

/** A copy with its own paint colour (geometry shared). */
function paintCopy(src: Object3D, paint: number): Object3D {
  const copy = src.clone(true);
  let own: Material | null = null;
  copy.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh || Array.isArray(m.material)) return;
    if (m.material.name === 'Paint 1 Carmine') {
      own ??= Object.assign(m.material.clone(), {}) as MeshStandardMaterial;
      (own as MeshStandardMaterial).color = new Color(paint);
      m.material = own;
    }
  });
  return copy;
}

/** Body without wheels, and the wheels as hub-centred parts (spin about X). */
export function supercarParts(paint: number): { body: Group; wheels: { obj: Object3D; x: number; y: number; z: number }[] } | null {
  if (!body) return null;
  const g = new Group();
  g.add(paintCopy(body, paint));
  const wheels = wheelTemplates.map((w) => ({ obj: w.obj.clone(true), x: w.x, y: w.y, z: w.z }));
  return { body: g, wheels };
}

/** The whole car (wheels in place) as one group. */
export function supercarWhole(paint: number): Group | null {
  const p = supercarParts(paint);
  if (!p) return null;
  for (const w of p.wheels) {
    w.obj.position.set(w.x, w.y, w.z);
    p.body.add(w.obj);
  }
  return p.body;
}
