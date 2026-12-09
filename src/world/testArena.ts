import {
  AmbientLight,
  BoxGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DirectionalLight,
  HemisphereLight,
  InstancedMesh,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  PlaneGeometry,
  RepeatWrapping,
  Scene,
  Vector3,
  type WebGLRenderer,
} from 'three';
import type { CollisionWorld } from '../physics/collision';

const GROUND_SIZE = 3000; // m
const TILE = 10; // m covered by one texture tile (5 × 2 m cells)

/**
 * Flat test arena: a large gridded ground plane (2 m cells, 10 m major lines),
 * a slalom row of tall poles and scattered boxes to judge speed and orientation.
 * Every solid object gets a matching collider.
 */
export function buildTestArena(scene: Scene, renderer: WebGLRenderer, collision: CollisionWorld): void {
  scene.add(new HemisphereLight(0xcfe3ff, 0x4a5a3a, 1.2));
  scene.add(new AmbientLight(0xffffff, 0.25));
  const sun = new DirectionalLight(0xfff2dd, 1.6);
  sun.position.set(300, 500, 200);
  scene.add(sun);

  const tex = new CanvasTexture(gridCanvas());
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.repeat.set(GROUND_SIZE / TILE, GROUND_SIZE / TILE);
  tex.minFilter = LinearMipmapLinearFilter;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const ground = new Mesh(new PlaneGeometry(GROUND_SIZE, GROUND_SIZE), new MeshLambertMaterial({ map: tex }));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);
  // Ground collider: a thick slab whose top face is y = 0.
  collision.addBox(new Vector3(0, -5, 0), new Vector3(GROUND_SIZE / 2, 5, GROUND_SIZE / 2));

  const m = new Matrix4();

  // Slalom: two rows of 8 m poles every 15 m, heading out along −Z from the spawn pad.
  const POLE_H = 8;
  const POLE_R = 0.15;
  const poleGeo = new CylinderGeometry(POLE_R, POLE_R, POLE_H, 12);
  poleGeo.translate(0, POLE_H / 2, 0);
  const poles = new InstancedMesh(poleGeo, new MeshLambertMaterial({ color: 0xffffff }), 40);
  for (let i = 0; i < 20; i++) {
    for (const side of [-1, 1]) {
      const idx = i * 2 + (side > 0 ? 1 : 0);
      const base = new Vector3(side * 6 + (i % 2) * 3, 0, -20 - i * 15);
      poles.setMatrixAt(idx, m.makeTranslation(base));
      collision.addCylinder(base, POLE_H, POLE_R);
      poles.setColorAt(idx, new Color(i % 2 ? 0xff3b30 : 0xf2f2f2));
    }
  }
  scene.add(poles);

  // Boxes: deterministic pseudo-random scatter so the layout is the same every run.
  const rand = mulberry32(7);
  const count = 60;
  const boxes = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshLambertMaterial(), count);
  const palette = [0x4f7cac, 0xc9a227, 0x6a994e, 0xbc4749, 0x8d99ae];
  for (let i = 0; i < count; i++) {
    const angle = rand() * Math.PI * 2;
    const dist = 30 + rand() * 220;
    const w = 2 + rand() * 6;
    const h = 1 + rand() * 12;
    const d = 2 + rand() * 6;
    const center = new Vector3(Math.cos(angle) * dist, h / 2, Math.sin(angle) * dist);
    m.makeScale(w, h, d).setPosition(center);
    boxes.setMatrixAt(i, m);
    collision.addBox(center, new Vector3(w / 2, h / 2, d / 2));
    boxes.setColorAt(i, new Color(palette[i % palette.length]));
  }
  scene.add(boxes);

  // Spawn pad.
  const pad = new Mesh(new BoxGeometry(0.6, 0.02, 0.6), new MeshLambertMaterial({ color: 0x2b2f36 }));
  pad.position.y = 0.01;
  scene.add(pad);
  collision.addBox(pad.position, new Vector3(0.3, 0.01, 0.3));
}

/** One 10 m ground tile: grass-grey base, thin 2 m lines, a bold line on the edge. */
function gridCanvas(): HTMLCanvasElement {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  if (!g) throw new Error('2D canvas unavailable');
  g.fillStyle = '#5f7356';
  g.fillRect(0, 0, size, size);
  g.fillStyle = '#7d9173';
  const cell = size / 5;
  for (let i = 1; i < 5; i++) {
    g.fillRect(i * cell - 1, 0, 2, size);
    g.fillRect(0, i * cell - 1, size, 2);
  }
  g.fillStyle = '#c8d4bf';
  g.fillRect(0, 0, 4, size);
  g.fillRect(0, 0, size, 4);
  return c;
}

/** Small seeded PRNG (mulberry32). */
function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
