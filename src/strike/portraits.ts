import RAPIER from '@dimforge/rapier3d-compat';
import { AmbientLight, Color, DirectionalLight, Mesh, MeshLambertMaterial, PerspectiveCamera, PlaneGeometry, Scene, Vector3, WebGLRenderer } from 'three';
import { Dog } from './dog';
import { P } from './humanoid';
import { PartRenderer } from './partRenderer';
import { Person, type Post } from './person';
import type { SpecialSide } from './strikeWorld';

/** How each special target is posed for their photo (the same way they stand about in the game). */
const POSTS: Record<SpecialSide, Post> = {
  special: { kind: 'guard', side: 'special', x: 0, z: 0, y: 0, heading: 200, act: 'smokeDrink' },
  gremlin: { kind: 'patrol', side: 'gremlin', a: [0, 0], b: [0, -30], y: 0 },
  hoodie: { kind: 'patrol', side: 'hoodie', a: [0, 0], b: [0, -30], y: 0 },
  scrangini: { kind: 'patrol', side: 'scrangini', a: [0, 0], b: [0, -30], y: 0 },
  glutton: { kind: 'guard', side: 'glutton', x: 0, z: 0, y: 0, heading: 200 },
};

/**
 * Surveillance-style head-and-shoulders photos of the special targets, drawn
 * once with a small throwaway renderer: the in-game figure, posed as they
 * are in the world, against a dull wall, slightly from one side. Returned as
 * image URLs keyed by side.
 */
export function renderPortraits(sides: readonly SpecialSide[], width = 360, height = 420): Record<string, string> {
  const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(width, height, false);
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  const camera = new PerspectiveCamera(30, width / height, 0.05, 50);
  const out: Record<string, string> = {};

  for (const side of sides) {
    const scene = new Scene();
    scene.background = new Color(0x2c302a);
    scene.add(new AmbientLight(0xffffff, 1.1));
    const key = new DirectionalLight(0xfff2dd, 2.4);
    key.position.set(-2, 3, -3);
    scene.add(key);
    const parts = new PartRenderer(400, 0, 0, 1);
    scene.add(parts.mesh, ...parts.shapeMeshes);

    const person = new Person(world, POSTS[side]);
    const dog = side === 'gremlin' ? new Dog(scene, world) : null;
    // Step a little so the walk and smoking cycles are mid-motion, not frozen at the start.
    for (let i = 0; i < 40; i++) person.update(1 / 60, i / 60);
    dog?.carry(person.frames[P.torso]!);
    parts.begin();
    parts.close = true;
    person.draw(parts);
    parts.end();

    // A wall behind them, facing the camera.
    const chest = person.chest(new Vector3());
    const forward = new Vector3(0, 0, -1).applyMatrix4(person.frames[P.pelvis]!).sub(new Vector3().setFromMatrixPosition(person.frames[P.pelvis]!)).setY(0).normalize();
    const wall = new Mesh(new PlaneGeometry(8, 8), new MeshLambertMaterial({ color: 0x8a8d84 }));
    wall.position.copy(chest).addScaledVector(forward, -2.2);
    wall.lookAt(chest);
    scene.add(wall);

    // Head and shoulders, from in front and a little to the side, slightly above.
    const head = new Vector3().setFromMatrixPosition(person.frames[P.head]!).add(new Vector3(0, 0.1, 0));
    const side3 = new Vector3(forward.z, 0, -forward.x);
    camera.position.copy(head).addScaledVector(forward, 1.75).addScaledVector(side3, 0.45).add(new Vector3(0, 0.1, 0));
    camera.lookAt(head.clone().lerp(chest, 0.45));
    renderer.render(scene, camera);
    out[side] = renderer.domElement.toDataURL('image/png');
    parts.mesh.geometry.dispose();
  }
  world.free();
  renderer.dispose();
  renderer.forceContextLoss();
  return out;
}
