import {
  AdditiveBlending,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  type Scene,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import { terrainHeight } from '../world/terrain';
import { PARADE } from '../world/layout';
import { PUB_AT } from '../world/structures/pub';
import { VICTORY } from './config';
import { animateScientist, buildScientist } from './scientist';

const DEG = Math.PI / 180;
/** Pub-local spot (x along the frontage, z out from the door) to world, as the pub is built. */
function pubSpot(lx: number, lz: number, out: Vector3): Vector3 {
  const a = -PARADE.headingDeg * DEG;
  const x = PUB_AT + lx;
  return out.set(PARADE.x + x * Math.cos(a) + lz * Math.sin(a), 0, PARADE.z - x * Math.sin(a) + lz * Math.cos(a));
}

/**
 * Zombie mode: the victory cutscene when Patient Zero dies. Letterbox bars
 * come in and the camera circles the fallen boss; the cure canister rises out
 * of the body, glowing, and bursts in a flash; then the camera climbs high
 * over the town as a wave of green-white cure rolls out across it, every
 * zombie dropping as it passes and the rifts in the sky closing. Titles tell
 * the story; at the end the results come up.
 */
export class Victory {
  active = false;
  /** Seconds into the cutscene. */
  t = 0;
  private readonly at = new Vector3();
  private readonly root = new Group();
  private readonly canister = new Group();
  private readonly wave: Mesh;
  private readonly ring: Mesh;
  private readonly waveMat: MeshBasicMaterial;
  private readonly ringMat: MeshBasicMaterial;
  private readonly bars: HTMLDivElement;
  private readonly title: HTMLDivElement;
  private readonly flash: HTMLDivElement;
  private said = -1;
  /** Runs on the clock, not frame time, so a slow machine keeps pace with everyone else. */
  private startMs = 0;
  private burstDone = false;
  /** The ending: the mad scientist with a well-earned pint outside the Coach and Horses. */
  private readonly scientist = buildScientist(true);
  private readonly sciAt = new Vector3();
  private readonly sciCam = new Vector3();

  constructor(scene: Scene, private readonly onBurst: () => void) {
    const glow = new MeshBasicMaterial({ color: 0xb8ffb0, blending: AdditiveBlending, transparent: true, depthWrite: false });
    const glass = new MeshBasicMaterial({ color: 0x5dff7a });
    const cap = new MeshBasicMaterial({ color: 0xd8dde0 });
    const body = new Mesh(new CylinderGeometry(0.12, 0.12, 0.42, 16), glass);
    const top = new Mesh(new CylinderGeometry(0.13, 0.13, 0.07, 16), cap);
    top.position.y = 0.24;
    const bottom = top.clone();
    bottom.position.y = -0.24;
    const halo = new Mesh(new SphereGeometry(0.5, 16, 12), glow);
    this.canister.add(body, top, bottom, halo);
    this.waveMat = new MeshBasicMaterial({ color: 0x9dffb0, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: 2 });
    this.wave = new Mesh(new SphereGeometry(1, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), this.waveMat);
    this.ringMat = new MeshBasicMaterial({ color: 0xeaffd8, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false });
    this.ring = new Mesh(new TorusGeometry(1, 0.025, 8, 96), this.ringMat);
    this.ring.rotation.x = Math.PI / 2;
    this.root.add(this.canister, this.wave, this.ring);
    this.root.visible = false;
    scene.add(this.root);
    pubSpot(2.6, -7.2, this.sciAt);
    this.sciAt.y = terrainHeight(this.sciAt.x, this.sciAt.z);
    pubSpot(1.2, -11.5, this.sciCam);
    this.sciCam.y = this.sciAt.y + 1.55;
    this.scientist.position.copy(this.sciAt);
    // Facing out of the porch toward the street (and the camera).
    this.scientist.rotation.y = Math.atan2(this.sciCam.x - this.sciAt.x, this.sciCam.z - this.sciAt.z);
    this.scientist.visible = false;
    scene.add(this.scientist);

    this.bars = document.createElement('div');
    this.bars.className = 'victory-bars';
    this.bars.innerHTML = '<div></div><div></div>';
    this.title = document.createElement('div');
    this.title.className = 'victory-title';
    this.flash = document.createElement('div');
    this.flash.className = 'victory-flash';
    document.body.append(this.bars, this.title, this.flash);
  }

  /** Patient Zero fell at `at`: roll the cutscene. */
  start(at: Vector3): void {
    if (this.active) return;
    this.active = true;
    this.t = 0;
    this.startMs = performance.now();
    this.said = -1;
    this.burstDone = false;
    this.at.copy(at);
    this.at.y = Math.max(at.y, terrainHeight(at.x, at.z));
    this.root.visible = true;
    this.canister.visible = true;
    this.waveMat.opacity = this.ringMat.opacity = 0;
    this.bars.classList.add('on');
  }

  /** Stop (the run ended or was abandoned). */
  stop(): void {
    this.active = false;
    this.root.visible = false;
    this.scientist.visible = false;
    this.bars.classList.remove('on');
    this.title.classList.remove('on');
    this.flash.classList.remove('on');
  }

  /** Advance; returns true while it's still running. */
  update(dt: number): boolean {
    if (!this.active) return false;
    this.t = Math.max(this.t + Math.min(dt, 0.001), (performance.now() - this.startMs) / 1000);
    const t = this.t;
    const B = VICTORY.burst;
    // The canister rises out of the body, spinning, glowing brighter, then bursts.
    const rise = Math.min(1, Math.max(0, (t - 0.8) / (B - 0.8)));
    this.canister.position.set(this.at.x, this.at.y + 0.6 + rise * rise * 2.6, this.at.z);
    this.canister.rotation.y = t * (2 + rise * 10);
    this.canister.scale.setScalar(1 + rise * 0.4 + Math.sin(t * 30) * 0.05 * rise);
    if (t >= B && !this.burstDone) {
      this.burstDone = true;
      this.canister.visible = false;
      this.flash.classList.remove('on');
      void this.flash.offsetWidth;
      this.flash.classList.add('on');
      this.onBurst();
    }
    // The wave of cure: a glowing dome and a bright ring on the ground, rolling out over the town.
    if (t >= B) {
      const r = 2 + (t - B) * VICTORY.waveSpeed;
      this.wave.position.copy(this.at);
      this.wave.scale.set(r, r * 0.35, r);
      this.ring.position.set(this.at.x, this.at.y + 0.5, this.at.z);
      this.ring.scale.setScalar(r);
      const fade = Math.max(0, 1 - (t - B) / (VICTORY.length - B - 0.5));
      this.waveMat.opacity = 0.32 * fade;
      this.ringMat.opacity = 0.9 * fade;
    }
    // The ending shot: the scientist raising his pint outside the pub.
    const P = VICTORY.pub;
    this.scientist.visible = t >= P - 0.2;
    if (this.scientist.visible) animateScientist(this.scientist, t);
    // The titles.
    const line = t < B ? 0 : t < B + 3.2 ? 1 : t < P ? 2 : 3;
    if (line !== this.said && t > 0.4) {
      this.said = line;
      this.title.textContent = ['PATIENT ZERO IS DEAD', 'THE CURE IS RELEASED', 'THE TOWN IS SAVED', 'CHEERS'][line]!;
      this.title.classList.remove('on');
      void this.title.offsetWidth;
      this.title.classList.add('on');
    }
    if (t >= VICTORY.length) {
      this.stop();
      return false;
    }
    return true;
  }

  /** Where the camera goes: circling the body, then climbing high over the town as the wave spreads. */
  camera(eye: Vector3, target: Vector3): number {
    const t = this.t;
    const B = VICTORY.burst;
    const a = 0.6 + t * 0.35;
    if (t < B) {
      const r = 6.5 - t * 0.5;
      eye.set(this.at.x + Math.sin(a) * r, this.at.y + 1.6 + t * 0.25, this.at.z + Math.cos(a) * r);
      target.set(this.at.x, this.at.y + 0.8 + Math.min(1, t / B) * 2.2, this.at.z);
      return 50;
    }
    if (t >= VICTORY.pub) {
      // A slow push in on the scientist, toasting with his pint in the porch.
      const k = Math.min(1, (t - VICTORY.pub) / (VICTORY.length - VICTORY.pub));
      eye.lerpVectors(this.sciCam, this.sciAt, k * 0.35);
      eye.y = this.sciCam.y - k * 0.1;
      target.set(this.sciAt.x, this.sciAt.y + 1.45, this.sciAt.z);
      return 45;
    }
    const k = Math.min(1, (t - B) / 4.5);
    const e = k * k * (3 - 2 * k);
    const r = 5 + e * 150;
    eye.set(this.at.x + Math.sin(a) * r, this.at.y + 3 + e * 120, this.at.z + Math.cos(a) * r);
    target.set(this.at.x, this.at.y + 3 * (1 - e), this.at.z);
    return 50 + e * 15;
  }
}
