import { CanvasTexture, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicMaterial, PlaneGeometry, Sphere, Vector3 } from 'three';
import { mulberry32 } from './builder';

const PUFFS = 14;
/** Beyond this (m) a wisp is a few faint pixels. */
const SEEN = 160;
const LIFE = 4.5; // seconds each puff lives

/**
 * A puff always faces you, like a sprite, but a whole wisp's worth are drawn
 * in one go: each instance has its place, its size and how faint it is.
 */
function puffMaterial(): MeshBasicMaterial {
  const mat = new MeshBasicMaterial({ map: puffTexture(), color: 0xc8c8c8, transparent: true, depthWrite: false });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 place;\nattribute float faint;\nvarying float vFaint;')
      .replace('#include <project_vertex>', `vFaint = faint;
        vec4 mvPosition = modelViewMatrix * vec4(place.xyz, 1.0);
        mvPosition.xy += position.xy * place.w;
        gl_Position = projectionMatrix * mvPosition;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vFaint;')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.a *= vFaint;');
  };
  mat.customProgramCacheKey = () => 'puffs';
  return mat;
}
let material: MeshBasicMaterial | null = null;

/** A thin wisp of rising cigarette smoke: a few soft puffs drifting up and fading. */
export class Smoke {
  readonly group = new Group();
  private readonly puffs: { age: number; drift: Vector3 }[] = [];
  private readonly place = new InstancedBufferAttribute(new Float32Array(PUFFS * 4), 4);
  private readonly faint = new InstancedBufferAttribute(new Float32Array(PUFFS), 1);

  constructor(origin: Vector3) {
    this.group.position.copy(origin);
    const rand = mulberry32(5);
    for (let i = 0; i < PUFFS; i++) this.puffs.push({ age: (i / PUFFS) * LIFE, drift: new Vector3(rand() - 0.5, 0, rand() - 0.5).multiplyScalar(0.25) });
    const plane = new PlaneGeometry(1, 1);
    const g = new InstancedBufferGeometry();
    g.index = plane.index;
    g.setAttribute('position', plane.getAttribute('position'));
    g.setAttribute('uv', plane.getAttribute('uv'));
    g.setAttribute('place', this.place);
    g.setAttribute('faint', this.faint);
    g.instanceCount = PUFFS;
    g.boundingSphere = new Sphere(new Vector3(0, 1.4, 0), 2.6);
    this.group.add(new Mesh(g, (material ??= puffMaterial())));
  }

  /** With `eye` (the camera), wisps too far off to make out aren't drawn. */
  update(dt: number, eye?: Vector3): void {
    if (eye) {
      this.group.visible = this.group.position.distanceToSquared(eye) < SEEN * SEEN;
      if (!this.group.visible) return;
    }
    this.puffs.forEach((p, i) => {
      p.age = (p.age + dt) % LIFE;
      const t = p.age / LIFE;
      this.place.setXYZW(i, p.drift.x * p.age + Math.sin(p.age * 1.7) * 0.08, t * 2.6, p.drift.z * p.age, 0.25 + t * 1.1);
      this.faint.setX(i, 0.45 * Math.sin(Math.PI * t));
    });
    this.place.needsUpdate = this.faint.needsUpdate = true;
  }
}

let shared: CanvasTexture | null = null;

/** Soft round white puff, shared by every smoke and fire sprite. */
export function puffTexture(): CanvasTexture {
  shared ??= new CanvasTexture(puffCanvas());
  return shared;
}

function puffCanvas(): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d');
  if (!g) throw new Error('2D canvas unavailable');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return cv;
}
