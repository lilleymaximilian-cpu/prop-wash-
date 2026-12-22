import { CanvasTexture, Group, Sprite, SpriteMaterial, Vector3 } from 'three';
import { mulberry32 } from './builder';

const PUFFS = 14;
/** Beyond this (m) a wisp is a few faint pixels. */
const SEEN = 160;
const LIFE = 4.5; // seconds each puff lives

/** A thin wisp of rising cigarette smoke: a few soft sprites drifting up and fading. */
export class Smoke {
  readonly group = new Group();
  private readonly puffs: { sprite: Sprite; age: number; drift: Vector3 }[] = [];

  constructor(origin: Vector3) {
    this.group.position.copy(origin);
    const rand = mulberry32(5);
    const tex = puffTexture();
    for (let i = 0; i < PUFFS; i++) {
      const mat = new SpriteMaterial({ map: tex, color: 0xc8c8c8, transparent: true, depthWrite: false });
      const sprite = new Sprite(mat);
      this.group.add(sprite);
      this.puffs.push({ sprite, age: (i / PUFFS) * LIFE, drift: new Vector3(rand() - 0.5, 0, rand() - 0.5).multiplyScalar(0.25) });
    }
  }

  /** With `eye` (the camera), wisps too far off to make out aren't drawn. */
  update(dt: number, eye?: Vector3): void {
    if (eye) {
      this.group.visible = this.group.position.distanceToSquared(eye) < SEEN * SEEN;
      if (!this.group.visible) return;
    }
    for (const p of this.puffs) {
      p.age = (p.age + dt) % LIFE;
      const t = p.age / LIFE;
      p.sprite.position.set(p.drift.x * p.age + Math.sin(p.age * 1.7) * 0.08, t * 2.6, p.drift.z * p.age);
      const s = 0.25 + t * 1.1;
      p.sprite.scale.set(s, s, s);
      p.sprite.material.opacity = 0.45 * Math.sin(Math.PI * t);
    }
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
