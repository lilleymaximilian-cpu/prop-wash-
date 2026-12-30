import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Sprite,
  SpriteMaterial,
  Vector3,
  type Scene,
} from 'three';
import { flashLight } from './flashLight';
import type { CollisionWorld } from '../physics/collision';
import { terrainHeight } from '../world/terrain';

/*
 * The homing launcher's missiles. Each leaves the tube at a modest speed,
 * its motor lights after a moment and it speeds up to full pace, trailing
 * fire and grey smoke. Locked on (see main.ts), it steers after its target
 * with a limited turn rate, leading it slightly; without a lock it flies
 * straight. It goes off on touching anything solid, on getting within a
 * couple of metres of its target, or when the motor burns out.
 */

/** Where a locked missile is steering: a vehicle ('v') or helicopter ('h') by index. */
export interface MissileTarget {
  m: 'v' | 'h';
  i: number;
}

const LAUNCH_SPEED = 26;
const TOP_SPEED = 95;
const BOOST = 120;
/** How fast it can turn (rad/s): enough to catch a helicopter, not to hit something beside you. */
const TURN = 2.6;
const LIFE = 7;
/** A tank shell's speed (m/s). */
const SHELL_SPEED = 170;
const PROXIMITY = 2.4;

interface Flight {
  group: Group;
  pos: Vector3;
  vel: Vector3;
  target: MissileTarget | null;
  /** An artillery rocket: up out of the tube, over, and down on this spot. */
  to: Vector3 | null;
  /** Where the target was last frame (for leading it), or null. */
  last: Vector3 | null;
  age: number;
  puff: number;
  ignore: number;
  /** A tank shell: fast, straight, a glowing tracer instead of a missile. */
  shell: boolean;
}

interface Puff {
  sprite: Sprite;
  life: number;
  max: number;
  grow: number;
  rise: number;
}

const tmp = new Vector3();
const want = new Vector3();
const aim = new Vector3();
const dirV = new Vector3();

export class Missiles {
  private readonly flights: Flight[] = [];
  private readonly puffs: Puff[] = [];
  private readonly lightAt = new Vector3();
  private readonly bodyGeo = new CylinderGeometry(0.045, 0.045, 0.9, 12).rotateX(Math.PI / 2);
  private readonly noseGeo = new ConeGeometry(0.045, 0.16, 12).rotateX(-Math.PI / 2);
  private readonly finGeo = new BoxGeometry(0.006, 0.12, 0.14);
  private readonly canardGeo = new BoxGeometry(0.004, 0.06, 0.05);
  private readonly flameGeo = new ConeGeometry(0.05, 0.55, 10).rotateX(Math.PI / 2);
  private readonly bodyMat = new MeshStandardMaterial({ color: 0x6b7058, metalness: 0.3, roughness: 0.6 });
  private readonly noseMat = new MeshStandardMaterial({ color: 0x2a2c2e, metalness: 0.5, roughness: 0.3 });
  private readonly flameMat = new MeshBasicMaterial({ color: 0xffd080, toneMapped: false, transparent: true, opacity: 0.95, blending: AdditiveBlending, depthWrite: false });

  constructor(
    private readonly scene: Scene,
    private readonly collision: CollisionWorld,
    /** Where a target is now (null once it's destroyed). */
    private readonly locate: (t: MissileTarget, out: Vector3) => Vector3 | null,
    /** It went off at `at`. */
    private readonly boom: (at: Vector3, rocket: boolean) => void,
  ) {
    flashLight.addTo(scene);
    const smoke = puffTexture();
    for (let i = 0; i < 220; i++) {
      const sprite = new Sprite(new SpriteMaterial({ map: smoke, color: 0xb8b4ac, transparent: true, depthWrite: false, opacity: 0 }));
      sprite.visible = false;
      scene.add(sprite);
      this.puffs.push({ sprite, life: 0, max: 1, grow: 1, rise: 0 });
    }
  }

  /** Any in the air (for the camera and sound). */
  get flying(): number {
    return this.flights.length;
  }

  /** Fire one from `from` along `dir`; `ignore` is a collider it can pass through (the car you're in). */
  launch(from: Vector3, dir: Vector3, target: MissileTarget | null, ignore = -1, shell = false, to: Vector3 | null = null): void {
    const group = new Group();
    const body = new Mesh(this.bodyGeo, this.bodyMat);
    body.castShadow = true;
    group.add(body);
    const nose = new Mesh(this.noseGeo, this.noseMat);
    nose.position.z = -0.53;
    group.add(nose);
    for (let k = 0; k < 4; k++) {
      // Tail fins, and small canards near the nose.
      const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
      const f = new Mesh(this.finGeo, this.noseMat);
      f.position.set(Math.cos(a) * 0.08, Math.sin(a) * 0.08, 0.36);
      f.rotation.z = a - Math.PI / 2;
      group.add(f);
      const c = new Mesh(this.canardGeo, this.noseMat);
      c.position.set(Math.cos(a) * 0.06, Math.sin(a) * 0.06, -0.3);
      c.rotation.z = a - Math.PI / 2;
      group.add(c);
    }
    const flame = new Mesh(this.flameGeo, this.flameMat);
    flame.position.z = 0.72;
    flame.name = 'flame';
    flame.visible = false;
    group.add(flame);
    group.position.copy(from);
    group.lookAt(tmp.copy(from).sub(dir));
    this.scene.add(group);
    if (shell) {
      // A tank shell: no body to see at that speed, just a hot streak.
      for (const c of group.children) c.visible = false;
      flame.visible = true;
      flame.scale.set(1.6, 1.6, 6);
      this.flights.push({ group, pos: from.clone(), vel: dir.clone().normalize().multiplyScalar(SHELL_SPEED), target: null, to: null, last: null, age: 0, puff: 0, ignore, shell });
      this.blast(from, dir);
      return;
    }
    this.flights.push({ group, pos: from.clone(), vel: dir.clone().normalize().multiplyScalar(to ? LAUNCH_SPEED * 2 : LAUNCH_SPEED), target, to: to?.clone() ?? null, last: null, age: 0, puff: 0, ignore, shell });
    // The launch: a cloud out of both ends of the tube.
    for (let i = 0; i < 10; i++) this.smoke(tmp.copy(from).addScaledVector(dir, -0.8 - Math.random() * 1.5), 0.6 + Math.random() * 0.6, 1.2 + Math.random(), 0.5);
    for (let i = 0; i < 4; i++) this.smoke(tmp.copy(from).addScaledVector(dir, 0.3 + Math.random()), 0.4, 0.8, 0.3);
  }

  update(dt: number): void {
    let glow = 0;
    for (let n = this.flights.length - 1; n >= 0; n--) {
      const f = this.flights[n]!;
      f.age += dt;
      const lit = f.age > 0.18 && !f.shell;
      const speed = f.vel.length();
      if (f.shell) {
        f.vel.y -= 3 * dt;
        this.lightAt.copy(f.pos);
        glow += 1;
      } else if (lit) {
        // Motor on: speed up to full pace, and steer after the target.
        const v = Math.min(TOP_SPEED, speed + BOOST * dt);
        dirV.copy(f.vel).divideScalar(speed || 1);
        const at = f.target ? this.locate(f.target, aim) : null;
        if (f.target && !at) f.target = null;
        if (f.to && f.age > 0.55) {
          // Over the top, then nose down onto it: high while it's far off, straight at it from there.
          const flat = Math.hypot(f.to.x - f.pos.x, f.to.z - f.pos.z);
          want.copy(f.to).setY(f.to.y + Math.max(0, flat - 25) * 0.42).sub(f.pos).normalize();
          const angle = dirV.angleTo(want);
          if (angle > 1e-4) dirV.lerp(want, Math.min(1, (TURN * dt) / angle)).normalize();
        }
        if (at) {
          // Lead it: where it'll be by the time we get there (from how it moved last frame).
          const d = at.distanceTo(f.pos);
          const last = f.last;
          f.last = (f.last ?? new Vector3()).copy(at);
          if (last && dt > 0) {
            tmp.copy(at).sub(last).divideScalar(dt);
            if (tmp.lengthSq() < 80 * 80) at.addScaledVector(tmp, Math.min(2, d / v));
          }
          want.copy(at).sub(f.pos).normalize();
          const angle = dirV.angleTo(want);
          if (angle > 1e-4) dirV.lerp(want, Math.min(1, (TURN * dt) / angle)).normalize();
          if (d < PROXIMITY) {
            this.detonate(n, f.pos);
            continue;
          }
        }
        f.vel.copy(dirV).multiplyScalar(v);
        glow += 1;
      } else f.vel.y -= 4 * dt;
      // Hit something on the way?
      const step = f.vel.length() * dt;
      dirV.copy(f.vel).normalize();
      const hit = this.collision.rayHit(f.pos, dirV, step + 0.5, f.ignore);
      if (hit) {
        this.detonate(n, tmp.copy(f.pos).addScaledVector(dirV, Math.max(0, hit.toi - 0.1)));
        continue;
      }
      f.pos.addScaledVector(f.vel, dt);
      if (f.age > LIFE || f.pos.y < terrainHeight(f.pos.x, f.pos.z) - 0.2) {
        this.detonate(n, f.pos);
        continue;
      }
      f.group.position.copy(f.pos);
      f.group.lookAt(tmp.copy(f.pos).sub(f.vel));
      const flame = f.group.getObjectByName('flame');
      if (flame && !f.shell) {
        flame.visible = lit;
        flame.scale.set(1, 1, 0.8 + Math.random() * 0.5);
      }
      if (lit) {
        this.lightAt.copy(f.pos);
        // A puff of smoke every few metres along the trail.
        f.puff += step;
        while (f.puff > 0.9) {
          f.puff -= 0.9;
          this.smoke(tmp.copy(f.pos).addScaledVector(dirV, -0.8 - f.puff), 0.35, 1.6 + Math.random() * 1.2, 0.25);
        }
      }
    }
    if (glow) flashLight.offer(this.lightAt, 0xffa040, 14 * (0.8 + Math.random() * 0.4), 25);
    for (const p of this.puffs) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.sprite.visible = false;
        continue;
      }
      const k = 1 - p.life / p.max;
      p.sprite.scale.setScalar(p.grow * (0.4 + k * 2.2));
      p.sprite.position.y += p.rise * dt;
      p.sprite.material.opacity = 0.55 * (1 - k) * Math.min(1, k * 12);
    }
  }

  private detonate(n: number, at: Vector3): void {
    const f = this.flights[n]!;
    this.flights.splice(n, 1);
    this.scene.remove(f.group);
    this.boom(at.clone(), f.to !== null);
  }

  /** A tank gun's blast at the muzzle: a fireball of smoke out front and to the sides of the brake. */
  blast(at: Vector3, dir: Vector3): void {
    for (let i = 0; i < 14; i++) this.smoke(tmp.copy(at).addScaledVector(dir, 0.5 + Math.random() * 4).add(want.set(Math.random() - 0.5, Math.random() * 0.5, Math.random() - 0.5)), 1.4 + Math.random() * 1.2, 1.4 + Math.random() * 1.4, 0.6, 0xc9c2b6);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) this.smoke(tmp.set(-dir.z * s, 0, dir.x * s).multiplyScalar(0.6 + i * 0.7).add(at), 0.7, 1.2, 0.4, 0xc9c2b6);
  }

  /** Dust kicked up behind a track (brown, low, quick to settle). */
  dust(at: Vector3, size = 1): void {
    this.smoke(at, size * (0.8 + Math.random() * 0.6), 1.1 + Math.random() * 0.8, 0.35, 0x9a8466);
  }

  /** One puff of anything: an exhaust, a burning engine. */
  puff(at: Vector3, size: number, life: number, rise: number, colour: number): void {
    this.smoke(at, size, life, rise, colour);
  }

  private smoke(at: Vector3, size: number, life: number, rise: number, colour = 0xb8b4ac): void {
    const p = this.puffs.find((x) => x.life <= 0) ?? this.puffs[0]!;
    p.sprite.material.color.setHex(colour);
    p.sprite.position.copy(at);
    p.sprite.material.rotation = Math.random() * Math.PI * 2;
    p.sprite.visible = true;
    p.life = p.max = life;
    p.grow = size;
    p.rise = rise;
  }
}

/** A soft round smoke puff. */
function puffTexture(): CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new CanvasTexture(cv);
}
