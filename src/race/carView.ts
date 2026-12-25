import { BufferAttribute, type BufferGeometry, Euler, Group, type Material, Matrix4, Mesh, type Object3D, Quaternion, type Scene, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { dropTownCar } from '../strike/townCar';
import { vehicleWithWheels } from '../strike/vehicle';
import type { CarPose } from './racer';

const euler = new Euler(0, 0, 0, 'YXZ');

/** Which way up a car in this pose is. */
export function poseQuat(p: CarPose, out: Quaternion): Quaternion {
  return out.setFromEuler(euler.set(p.pitch, -p.heading, p.roll));
}

/**
 * The supercar is some ninety separate pieces, which is a lot to draw for
 * every car in a race. This joins those of one material into one (the wheels
 * apart, as they turn), once, for all of the race's cars to share.
 */
export class CarShapes {
  private readonly joined = new Map<string, BufferGeometry | null>();

  /** Swap the pieces under `root` for joined ones. `part` names it. */
  join(root: Object3D, part: string): void {
    root.updateMatrixWorld(true);
    const inv = new Matrix4().copy(root.matrixWorld).invert();
    const groups = new Map<string, Mesh[]>();
    const walk = (o: Object3D) => {
      if (!o.visible) return;
      const m = o as Mesh;
      if (m.isMesh && !Array.isArray(m.material)) {
        const key = [part, m.material.name, m.castShadow, m.renderOrder, Object.keys(m.geometry.attributes).sort()].join('|');
        const g = groups.get(key);
        if (g && g[0]!.material === m.material) g.push(m);
        else groups.set(g ? `${key}|${m.id}` : key, [m]);
      }
      for (const c of o.children) walk(c);
    };
    walk(root);
    for (const [key, meshes] of groups) {
      if (meshes.length < 2) continue;
      if (!this.joined.has(key)) this.joined.set(key, mergeGeometries(meshes.map((m) => plain(m, inv))));
      const geo = this.joined.get(key);
      if (!geo) continue; // (Pieces that won't go together stay as they are.)
      const one = new Mesh(geo, meshes[0]!.material);
      one.castShadow = meshes[0]!.castShadow;
      one.receiveShadow = meshes[0]!.receiveShadow;
      one.renderOrder = meshes[0]!.renderOrder;
      for (const m of meshes) {
        // (A piece may have others hung from it.)
        if (m.children.length) m.layers.disableAll();
        else m.removeFromParent();
      }
      root.add(one);
    }
  }

  dispose(): void {
    for (const g of this.joined.values()) g?.dispose();
    this.joined.clear();
  }
}

/** A piece's shape where it sits in the car, as ordinary numbers (the model file packs them smaller). */
function plain(m: Mesh, inv: Matrix4): BufferGeometry {
  const g = m.geometry.index ? m.geometry.clone() : m.geometry.clone().setIndex([...Array(m.geometry.attributes.position!.count).keys()]);
  g.morphAttributes = {};
  for (const [name, a] of Object.entries(g.attributes)) {
    const out = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = a.getComponent(i, k);
    g.setAttribute(name, new BufferAttribute(out, a.itemSize));
  }
  const at = new Matrix4().multiplyMatrices(inv, m.matrixWorld);
  g.applyMatrix4(at);
  if (at.determinant() < 0) {
    // A mirrored piece: its faces the right way round again.
    const x = g.index!;
    for (let i = 0; i < x.count; i += 3) {
      const b = x.getX(i + 1);
      x.setX(i + 1, x.getX(i + 2));
      x.setX(i + 2, b);
    }
  }
  return g;
}

/** Another racer's car: just what's seen of it (its driving is worked out elsewhere). */
export class CarView {
  readonly group = new Group();
  readonly pos = new Vector3();
  private readonly wheels: { mesh: Object3D; x: number; y: number; z: number; front: boolean }[];
  private readonly body: Group;
  private blink = 0;

  constructor(
    private readonly scene: Scene,
    colour: number,
    shapes: CarShapes,
  ) {
    const built = vehicleWithWheels('supercar', colour);
    const front = Math.min(...built.wheels.map((w) => w.z));
    this.wheels = built.wheels.map((w) => ({ ...w, front: w.z === front }));
    this.body = built.body;
    this.group.add(built.body);
    shapes.join(built.body, 'body');
    for (const [i, w] of this.wheels.entries()) {
      shapes.join(w.mesh, `wheel ${i}`);
      w.mesh.position.set(w.x, w.y, w.z);
      built.body.add(w.mesh);
    }
    scene.add(this.group);
  }

  show(p: CarPose, ghost: boolean, dt: number): void {
    this.pos.set(p.x, p.y, p.z);
    this.group.position.set(p.x, p.y + 0.05, p.z);
    poseQuat(p, this.group.quaternion);
    for (const w of this.wheels) w.mesh.rotation.set(-p.wheelTurn, w.front ? -p.steer : 0, 0);
    // Just put back on the track: it flickers while it can't be touched.
    this.blink = ghost ? this.blink + dt : 0;
    this.group.visible = this.blink % 0.24 < 0.16;
  }

  dispose(): void {
    this.scene.remove(this.group);
    // (The shapes are shared with every other supercar; only its own paint is its own.)
    const paint = new Set<Material>();
    this.group.traverse((o) => {
      const m = (o as Mesh).material as Material | undefined;
      if (m && !Array.isArray(m) && m.name === 'Paint 1 Carmine') paint.add(m);
    });
    for (const m of paint) m.dispose();
    dropTownCar(this.body);
  }
}
