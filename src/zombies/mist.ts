import { CanvasTexture, Group, Sprite, SpriteMaterial, Vector3, type Scene } from 'three';
import { terrainHeight } from '../world/terrain';
import { MIST } from './config';

interface Bank {
  sprite: Sprite;
  mat: SpriteMaterial;
  base: Vector3;
  drift: number;
  phase: number;
}

/**
 * Zombie mode: low banks of light, greenish fog here and there round the
 * town, drifting slowly. Soft sprites (no extra lighting cost); each fades
 * out as you walk into it so it never fills the screen. Placed the same on
 * every machine (a fixed seed).
 */
export class Mist {
  private readonly group = new Group();
  private readonly banks: Bank[] = [];
  private t = 0;

  constructor(scene: Scene) {
    this.group.visible = false;
    scene.add(this.group);
    const tex = puff();
    let seed = 12345;
    const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    for (let i = 0; i < MIST.banks; i++) {
      const x = MIST.centre.x + (rand() * 2 - 1) * MIST.spread;
      const z = MIST.centre.z + (rand() * 2 - 1) * MIST.spread;
      const w = MIST.width[0] + rand() * (MIST.width[1] - MIST.width[0]);
      const h = w * (0.22 + rand() * 0.12);
      const mat = new SpriteMaterial({ map: tex, color: MIST.colour, transparent: true, opacity: 0, depthWrite: false, fog: true });
      const sprite = new Sprite(mat);
      sprite.scale.set(w, h, 1);
      const base = new Vector3(x, terrainHeight(x, z) + h * 0.32, z);
      sprite.position.copy(base);
      this.group.add(sprite);
      this.banks.push({ sprite, mat, base, drift: 2 + rand() * 4, phase: rand() * Math.PI * 2 });
    }
  }

  show(on: boolean): void {
    this.group.visible = on;
  }

  /** Drift, and fade each bank out as the camera gets into it. */
  update(dt: number, camera: Vector3): void {
    if (!this.group.visible) return;
    this.t += dt;
    for (const b of this.banks) {
      const s = b.sprite;
      s.position.set(b.base.x + Math.sin(this.t * 0.05 + b.phase) * b.drift * 3, b.base.y + Math.sin(this.t * 0.2 + b.phase) * 0.3, b.base.z + Math.cos(this.t * 0.04 + b.phase) * b.drift * 3);
      const d = Math.hypot(s.position.x - camera.x, s.position.z - camera.z);
      const inside = s.scale.x * 0.35;
      const k = Math.min(1, Math.max(0, (d - inside) / (inside + 10)));
      b.mat.opacity = MIST.opacity * k;
    }
  }
}

/** A soft, lumpy white puff on a transparent canvas. */
function puff(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 9; i++) {
    const x = 40 + Math.random() * 176;
    const y = 50 + Math.random() * 30;
    const r = 30 + Math.random() * 30;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, 'rgba(255,255,255,0.45)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 128);
  }
  const t = new CanvasTexture(c);
  t.needsUpdate = true;
  return t;
}
