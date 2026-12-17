import { AdditiveBlending, CanvasTexture, Group, Mesh, MeshBasicMaterial, PlaneGeometry, type Scene, SRGBColorSpace, type Vector3 } from 'three';
import { RIFTS } from './config';

/**
 * Zombie mode: glowing rifts torn across the sky, jagged cracks of purple
 * and green that pulse and slowly drift. They sit far out on a shell round
 * the camera (like the sky itself), behind everything, and fade away when
 * the cure is released.
 */
export class Rifts {
  private readonly group = new Group();
  private readonly rifts: { mesh: Mesh; mat: MeshBasicMaterial; phase: number; speed: number; base: number }[] = [];
  private t = 0;
  /** 1 fully there .. 0 gone (eased towards `want`). */
  private level = 0;
  private want = 0;

  constructor(scene: Scene) {
    let seed = 4242;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const textures = [0, 1, 2, 3].map((i) => crack(rand, i % 2 === 0));
    for (let i = 0; i < RIFTS.count; i++) {
      const mat = new MeshBasicMaterial({ map: textures[i % textures.length]!, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, fog: false });
      const w = RIFTS.width[0] + rand() * (RIFTS.width[1] - RIFTS.width[0]);
      const mesh = new Mesh(new PlaneGeometry(w, w * 0.3), mat);
      // Somewhere round the sky, from low over the horizon to high up.
      const yaw = (i / RIFTS.count) * Math.PI * 2 + (rand() - 0.5) * 0.6;
      const up = 0.18 + rand() * 0.95;
      const r = RIFTS.distance;
      mesh.position.set(Math.sin(yaw) * Math.cos(up) * r, Math.sin(up) * r, -Math.cos(yaw) * Math.cos(up) * r);
      mesh.lookAt(0, 0, 0);
      mesh.rotateZ((rand() - 0.5) * 1.6);
      mesh.renderOrder = -1;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.rifts.push({ mesh, mat, phase: rand() * 6.28, speed: 0.4 + rand() * 0.8, base: 0.7 + rand() * 0.3 });
    }
    this.group.visible = false;
    scene.add(this.group);
  }

  /** In a zombie run (fading in) or not / cured (fading out). */
  show(on: boolean): void {
    this.want = on ? 1 : 0;
    if (on) this.group.visible = true;
  }

  update(dt: number, camera: Vector3): void {
    this.level += (this.want - this.level) * Math.min(1, dt * (this.want ? 0.8 : 0.6));
    if (this.want === 0 && this.level < 0.01) {
      this.level = 0;
      this.group.visible = false;
    }
    if (!this.group.visible) return;
    this.t += dt;
    this.group.position.copy(camera);
    this.group.rotation.y = this.t * 0.004;
    for (const r of this.rifts) {
      // A slow throb, with the odd flicker as if something's pushing through.
      const flicker = Math.sin(this.t * 13 + r.phase * 3) > 0.96 ? 0.35 : 0;
      r.mat.opacity = this.level * RIFTS.opacity * r.base * (0.72 + 0.28 * Math.sin(this.t * r.speed + r.phase) + flicker);
    }
  }
}

/** One rift: a jagged crack with branches, a white-hot core, a purple or green glow and the other colour at its fringe. */
function crack(rand: () => number, purple: boolean): CanvasTexture {
  const W = 1024;
  const H = 300;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const main = purple ? '190, 70, 255' : '90, 255, 110';
  const edge = purple ? '90, 255, 140' : '200, 80, 255';
  // The tear's path: a wandering line across, thickest in the middle.
  const pts: [number, number][] = [];
  let y = H / 2;
  for (let x = 40; x <= W - 40; x += 18) {
    y += (rand() - 0.5) * 34;
    y = Math.max(H * 0.25, Math.min(H * 0.75, y));
    pts.push([x, y]);
  }
  const stroke = (path: [number, number][], width: (k: number) => number, colour: string, blur: number) => {
    g.shadowColor = `rgba(${colour}, 1)`;
    g.shadowBlur = blur;
    g.strokeStyle = `rgba(${colour}, 1)`;
    g.lineCap = 'round';
    for (let i = 1; i < path.length; i++) {
      const k = i / path.length;
      g.lineWidth = width(k);
      g.beginPath();
      g.moveTo(path[i - 1]![0], path[i - 1]![1]);
      g.lineTo(path[i]![0], path[i]![1]);
      g.stroke();
    }
  };
  const swell = (k: number) => Math.sin(k * Math.PI);
  // Branches splitting off.
  const branches: [number, number][][] = [];
  for (let b = 0; b < 7; b++) {
    const start = pts[2 + Math.floor(rand() * (pts.length - 4))]!;
    const dir = rand() < 0.5 ? -1 : 1;
    const br: [number, number][] = [[start[0], start[1]]];
    let bx = start[0];
    let by = start[1];
    for (let s = 0; s < 6; s++) {
      bx += (rand() - 0.3) * 30;
      by += dir * (8 + rand() * 14);
      br.push([bx, by]);
    }
    branches.push(br);
  }
  stroke(pts, (k) => 10 + 40 * swell(k), edge, 60);
  for (const br of branches) stroke(br, (k) => 10 * (1 - k) + 2, edge, 30);
  stroke(pts, (k) => 6 + 24 * swell(k), main, 40);
  for (const br of branches) stroke(br, (k) => 6 * (1 - k) + 1, main, 18);
  stroke(pts, (k) => 1 + 7 * swell(k), '255, 245, 255', 12);
  // Soften the ends into nothing.
  g.globalCompositeOperation = 'destination-in';
  const fade = g.createLinearGradient(0, 0, W, 0);
  fade.addColorStop(0, 'rgba(0,0,0,0)');
  fade.addColorStop(0.15, 'rgba(0,0,0,1)');
  fade.addColorStop(0.85, 'rgba(0,0,0,1)');
  fade.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = fade;
  g.fillRect(0, 0, W, H);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}
