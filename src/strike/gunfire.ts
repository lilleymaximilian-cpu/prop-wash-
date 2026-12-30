import { smokeBetween } from './gadgets';
import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  Mesh,
  MeshBasicMaterial,
  Sprite,
  SpriteMaterial,
  Vector3,
  type Scene,
} from 'three';
import { flashLight } from './flashLight';
import { config } from '../config';
import type { CollisionWorld } from '../physics/collision';
import { SPAWNS } from '../world/layout';
import type { Person } from './person';

const cfg = config.strike.gunfire;
/**
 * Any soldier on foot can hit a pilot on foot: this likely per shot up
 * close, falling off to HIT_FAR at FAR metres (and nothing beyond), for
 * DAMAGE health a hit. (Drones and cars they always miss.)
 */
const HIT_NEAR = 0.12;
const HIT_FAR = 0.025;
const NEAR = 10;
const FAR = 80;
const DAMAGE = [6, 11] as const;
/** Within this far (m) of a launch pad you're safe: you can get your bearings when you step out. */
const SAFE = 28;
/**
 * They only bother shooting at a drone, a car or a helicopter (which they
 * can't hurt) this close (m), with longer pauses between bursts, so there's
 * not a constant patter of distant shots wherever you fly.
 */
const VEHICLE_RANGE = 70;
const VEHICLE_PAUSE = 1.8;
const tmp = new Vector3();
const dir = new Vector3();
const muzzle = new Vector3();

interface Shooter {
  person: Person;
  /** Seconds until the next line-of-sight check. */
  look: number;
  /** Has a clear shot at the drone (from the last check). */
  sees: boolean;
  /** Seconds until the next shot. */
  wait: number;
  /** Shots left in the current burst. */
  burst: number;
}

interface Flash {
  sprite: Sprite;
  life: number;
}

interface Tracer {
  mesh: Mesh;
  vel: Vector3;
  life: number;
}

/**
 * Soldiers shooting at the drone (all show: they can't hit it) and at
 * pilots on foot (they can, see HIT_NEAR).
 *
 * A soldier on foot who can see the drone (within range, nothing solid in
 * between) turns to face it, raises his rifle and fires short bursts with a
 * pause between them. Each shot is a muzzle flash, a faint pop (delayed by
 * the distance, as sound is) and now and then a tracer that goes wide.
 * Line-of-sight checks are spread over frames so they stay cheap.
 */
export class Gunfire {
  private readonly shooters: Shooter[];
  private readonly flashes: Flash[] = [];
  private readonly tracers: Tracer[] = [];
  private readonly lightAt = new Vector3();
  private lightLevel = 0;

  constructor(
    scene: Scene,
    private readonly collision: CollisionWorld,
    people: Person[],
    private readonly onShot: (at: Vector3) => void,
    /** A soldier's bullet hit the pilot on foot. */
    private readonly onHit: (damage: number, from: Vector3) => void = () => {},
  ) {
    this.shooters = people
      .filter((p) => p.armed && p.post.kind !== 'crew')
      .map((person, i) => ({ person, look: (i % 10) * 0.05, sees: false, wait: 0, burst: 0 }));
    flashLight.addTo(scene);
    const tex = flashTexture();
    for (let i = 0; i < 10; i++) {
      const sprite = new Sprite(new SpriteMaterial({ map: tex, color: 0xffd890, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false }));
      sprite.visible = false;
      scene.add(sprite);
      this.flashes.push({ sprite, life: 0 });
    }
    const geo = new BoxGeometry(0.04, 0.04, 2.5);
    for (let i = 0; i < 8; i++) {
      const mesh = new Mesh(geo, new MeshBasicMaterial({ color: 0xffb040, toneMapped: false }));
      mesh.visible = false;
      scene.add(mesh);
      this.tracers.push({ mesh, vel: new Vector3(), life: 0 });
    }
  }

  /**
   * `drone` is where to shoot (null when it's not flying: disarmed, crashed,
   * blown up); `onFoot` when that's the pilot on foot rather than a drone or car.
   */
  update(dt: number, drone: Vector3 | null, onFoot = false): void {
    for (const s of this.shooters) {
      const p = s.person;
      if (!p.alive || !drone || p.covering) {
        p.engage(null);
        s.sees = false;
        s.burst = 0;
        continue;
      }
      if ((s.look -= dt) <= 0) {
        s.look = 0.5;
        p.chest(tmp);
        const d = tmp.distanceTo(drone);
        s.sees = d < (onFoot ? cfg.range : VEHICLE_RANGE) && d > 2 && this.clear(tmp, drone, d);
      }
      p.engage(s.sees ? drone : null);
      if (!s.sees || !p.onTarget) continue;
      if ((s.wait -= dt) > 0) continue;
      if (s.burst <= 0) s.burst = cfg.burstMin + Math.floor(Math.random() * (cfg.burstMax - cfg.burstMin + 1));
      this.fire(p, drone, onFoot);
      s.burst--;
      s.wait = s.burst > 0 ? cfg.shotGap * (0.8 + Math.random() * 0.4) : (cfg.pauseMin + Math.random() * (cfg.pauseMax - cfg.pauseMin)) * (onFoot ? 1 : VEHICLE_PAUSE);
    }
    this.animate(dt);
  }

  /** Nothing solid between a soldier and the drone. */
  private clear(from: Vector3, to: Vector3, d: number): boolean {
    dir.copy(to).sub(from).normalize();
    return this.collision.rayStatic(from, dir, d - 0.5) === null && !smokeBetween(from, to);
  }

  private fire(p: Person, drone: Vector3, onFoot: boolean): void {
    p.muzzle(muzzle);
    let hit = false;
    const safe = SPAWNS.some((sp) => Math.hypot(drone.x - sp.x, drone.z - sp.z) < SAFE);
    if (onFoot && !safe && p.post.kind !== 'crew') {
      const d = muzzle.distanceTo(drone);
      const k = Math.min(1, Math.max(0, (d - NEAR) / (FAR - NEAR)));
      hit = d < FAR && Math.random() < HIT_NEAR + (HIT_FAR - HIT_NEAR) * k;
    }
    const f = this.flashes.find((x) => x.life <= 0) ?? this.flashes[0]!;
    f.life = 0.05;
    f.sprite.position.copy(muzzle);
    f.sprite.scale.setScalar(0.5 + Math.random() * 0.35);
    f.sprite.material.rotation = Math.random() * Math.PI;
    f.sprite.visible = true;
    this.lightAt.copy(muzzle);
    this.lightLevel = 6;
    if (Math.random() < cfg.tracerChance) {
      const t = this.tracers.find((x) => x.life <= 0) ?? this.tracers[0]!;
      // Aim at a point a few metres off the drone: they always miss (unless this one hit).
      if (hit) tmp.set(0, 0, 0);
      else tmp.set(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).normalize().multiplyScalar(cfg.missBy * (1 + Math.random()));
      dir.copy(drone).add(tmp).sub(muzzle).normalize();
      t.vel.copy(dir).multiplyScalar(320);
      t.mesh.position.copy(muzzle).addScaledVector(dir, 2);
      t.mesh.lookAt(tmp.copy(t.mesh.position).add(dir));
      t.life = 0.6;
      t.mesh.visible = true;
    }
    this.onShot(muzzle);
    if (hit) this.onHit(Math.round(DAMAGE[0] + Math.random() * (DAMAGE[1] - DAMAGE[0])), muzzle);
  }

  private animate(dt: number): void {
    for (const f of this.flashes) {
      if (f.life <= 0) continue;
      f.life -= dt;
      if (f.life <= 0) f.sprite.visible = false;
    }
    for (const t of this.tracers) {
      if (t.life <= 0) continue;
      t.life -= dt;
      t.mesh.position.addScaledVector(t.vel, dt);
      if (t.life <= 0) t.mesh.visible = false;
    }
    this.lightLevel *= Math.exp(-dt / 0.03);
    if (this.lightLevel >= 0.05) flashLight.offer(this.lightAt, 0xffc070, this.lightLevel, 14);
  }
}

/** A four-pointed star with a hot centre: the muzzle flash. */
export function flashTexture(): CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,230,1)');
  grad.addColorStop(0.25, 'rgba(255,200,90,0.9)');
  grad.addColorStop(1, 'rgba(255,120,20,0)');
  g.fillStyle = grad;
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const r = i % 2 ? 9 : 32;
    g.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r);
  }
  g.fill();
  return new CanvasTexture(cv);
}
