import {
  AdditiveBlending,
  NormalBlending,
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  Euler,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  Quaternion,
  Sprite,
  SpriteMaterial,
  Vector3,
  type Scene,
} from 'three';
import { flashLight } from './flashLight';
import { puffTexture } from '../world/smoke';

/** A flying bit: explosion debris (lands and rests) or a blood drop (lands as a flat splat). */
interface Particle {
  alive: boolean;
  pos: Vector3;
  vel: Vector3;
  rot: Euler;
  spin: Vector3;
  size: number;
  colour: Color;
  floor: number;
  landed: boolean;
  splat: boolean;
  life: number;
  /** Where it was thrown from (x, z), to re-check the ground once it has flown clear. */
  fromX: number;
  fromZ: number;
  checked: boolean;
}

interface Decal {
  pos: Vector3;
  yaw: number;
  radius: number;
  target: number;
  colour: Color;
  /** Its place on the graphics card is up to date. */
  sent?: boolean;
}

interface Blast {
  /** Soft additive flame puffs: a white-hot core then a rolling orange ball. */
  flames: { sprite: Sprite; offset: Vector3; grow: number; life: number; delay: number }[];
  puffs: { sprite: Sprite; vel: Vector3; grow: number }[];
  origin: Vector3;
  /** Surface under the blast: flames and smoke are kept above it rather than cut off by it. */
  floor: number;
  size: number;
  age: number;
}

/** A burning (or just smoking) wreck. */
export interface Fire {
  stop(): void;
}

const MAX_PARTICLES = 3000;
const MAX_DECALS = 160;
const BLAST_LIFE = 6;
const SMOKE_LIFE = 5;

const m = new Matrix4();
const q = new Quaternion();
const s = new Vector3();
const UP = new Vector3(0, 1, 0);

/**
 * Every short-lived visual in strike mode. Debris, blood and decals are pooled
 * in instanced meshes (one draw call each); fireballs and smoke are a handful
 * of meshes and sprites created per explosion and removed when done. The
 * shared flash light (flashLight.ts) gives the flash.
 */
export class Effects {
  private readonly particles: Particle[] = [];
  private nextParticle = 0;
  private readonly bits: InstancedMesh;
  private readonly decals: Decal[] = [];
  private nextDecal = 0;
  private readonly decalMesh: InstancedMesh;
  private readonly blasts: Blast[] = [];
  private readonly fires: { update: (dt: number) => boolean }[] = [];
  private readonly flashAt = new Vector3();
  private flashLevel = 0;

  /** The ground height under a point (set by the world), to land drops on. */
  groundAt: ((p: Vector3) => number) | null = null;

  constructor(private readonly scene: Scene) {
    this.bits = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshLambertMaterial(), MAX_PARTICLES);
    this.bits.frustumCulled = false;
    this.bits.setColorAt(0, new Color());
    this.bits.count = 0;
    scene.add(this.bits);

    const disc = new CircleGeometry(1, 18).rotateX(-Math.PI / 2);
    // Soft, ragged-edged stain tinted per decal; polygonOffset keeps it from flickering into the surface.
    const decalMat = new MeshLambertMaterial({
      map: stainTexture(),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    this.decalMesh = new InstancedMesh(disc, decalMat, MAX_DECALS);
    this.decalMesh.frustumCulled = false;
    this.decalMesh.receiveShadow = true;
    this.decalMesh.setColorAt(0, new Color());
    this.decalMesh.count = 0;
    scene.add(this.decalMesh);

    flashLight.addTo(scene);
  }

  /**
   * Fireball, smoke, flying debris, a light flash and a scorch mark.
   * `size` is the fireball radius (m); `floor` the surface height under it.
   */
  explode(at: Vector3, size: number, floor: number): void {
    const flames: Blast['flames'] = [];
    for (let i = 0; i < 16; i++) {
      const core = i < 3;
      const sprite = new Sprite(
        new SpriteMaterial({ map: puffTexture(), color: core ? 0xfff3c8 : 0xff8c2e, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false, opacity: 0 }),
      );
      sprite.position.copy(at);
      this.scene.add(sprite);
      flames.push({
        sprite,
        offset: core ? new Vector3() : randomDir().multiplyScalar(size * (0.2 + Math.random() * 0.5)),
        grow: size * (core ? 2.6 : 1.1 + Math.random() * 0.9),
        life: core ? 0.25 : 0.7 + Math.random() * 0.6,
        delay: core ? 0 : Math.random() * 0.08,
      });
    }

    const puffs: Blast['puffs'] = [];
    for (let i = 0; i < 12; i++) {
      const sprite = new Sprite(new SpriteMaterial({ map: puffTexture(), color: 0x2e2b28, transparent: true, depthWrite: false, opacity: 0 }));
      const out = randomDir().multiplyScalar(size * (0.8 + Math.random() * 1.6));
      out.y = Math.abs(out.y) * 0.8 + size * 0.6;
      sprite.position.copy(at);
      this.scene.add(sprite);
      puffs.push({ sprite, vel: out, grow: size * (1.4 + Math.random()) });
    }
    this.blasts.push({ flames, puffs, origin: at.clone(), floor, size, age: 0 });

    this.flashAt.copy(at);
    this.flashLevel = Math.max(this.flashLevel, 900 * size);

    const n = Math.round(20 + size * 10);
    for (let i = 0; i < n; i++) {
      const v = randomDir();
      v.y = Math.abs(v.y) + 0.2;
      v.multiplyScalar(6 + Math.random() * 14);
      const grey = 0.12 + Math.random() * 0.25;
      this.spawn(at, v, 0.04 + Math.random() * 0.14, new Color(grey, grey * 0.9, grey * 0.8), floor, false, 20);
    }
    if (at.y - floor < size * 1.5) this.decal(at, floor, size * 0.75, new Color(0x16130f));
  }

  /** A drill biting into steel: a few sparks thrown back along `out`. */
  grind(at: Vector3, out: Vector3, floor: number): void {
    for (let i = 0; i < 3; i++) {
      const v = randomDir().multiplyScalar(1 + Math.random() * 1.6).addScaledVector(out, 1.5 + Math.random() * 2.5);
      const hot = Math.random();
      this.spawn(at, v, 0.012 + Math.random() * 0.018, new Color(1, 0.55 + hot * 0.4, hot * 0.35), floor, false, 0.35 + Math.random() * 0.4);
    }
  }

  /** Hot sparks and fragments thrown out of a burning wreck (ammunition cooking off). */
  sparks(at: Vector3, floor: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const v = randomDir().multiplyScalar(4 + Math.random() * 10);
      v.y = Math.abs(v.y) * 1.4 + 3;
      const hot = Math.random();
      this.spawn(at, v, 0.03 + Math.random() * 0.05, new Color(1, 0.45 + hot * 0.45, hot * 0.25), floor, false, 1.2 + Math.random());
    }
  }

  /**
   * A car crashing into something at `speed` m/s: sparks off the metal, and
   * on a hard hit, glass and chips of `paint` thrown back off the surface.
   */
  crash(at: Vector3, normal: Vector3, floor: number, speed: number, paint: Color): void {
    const hard = Math.min(1, speed / 18);
    for (let i = 0; i < 4 + Math.round(16 * hard); i++) {
      const v = randomDir().multiplyScalar(2 + Math.random() * 5 * (0.5 + hard)).addScaledVector(normal, 2 + Math.random() * 3);
      v.y = Math.abs(v.y) + 1;
      const hot = Math.random();
      this.spawn(at, v, 0.012 + Math.random() * 0.02, new Color(1, 0.6 + hot * 0.35, 0.2 + hot * 0.3), floor, false, 0.3 + Math.random() * 0.35);
    }
    if (speed < 7) return;
    // Glass: little pale blue-white squares that skitter over the ground.
    for (let i = 0; i < Math.round(30 * hard); i++) {
      const v = randomDir().multiplyScalar(1.5 + Math.random() * 4).addScaledVector(normal, 1 + Math.random() * 3);
      v.y = Math.abs(v.y) * 1.2 + 1.5;
      const g = 0.75 + Math.random() * 0.25;
      this.spawn(at, v, 0.02 + Math.random() * 0.04, new Color(g * 0.85, g * 0.95, g), floor, false, 6 + Math.random() * 4);
    }
    // Bits of bodywork and trim.
    for (let i = 0; i < Math.round(12 * hard); i++) {
      const v = randomDir().multiplyScalar(2 + Math.random() * 4).addScaledVector(normal, 2 + Math.random() * 2);
      v.y = Math.abs(v.y) * 1.3 + 2;
      const c = Math.random() < 0.6 ? paint.clone().multiplyScalar(0.8 + Math.random() * 0.3) : new Color(0.08, 0.08, 0.09);
      this.spawn(at, v, 0.05 + Math.random() * 0.1, c, floor, false, 8 + Math.random() * 4);
    }
  }

  /** A bullet striking something hard: a puff of grit off the surface along its normal, and a spark or two. */
  impact(at: Vector3, normal: Vector3, floor: number): void {
    for (let i = 0; i < 7; i++) {
      const v = randomDir().multiplyScalar(0.8 + Math.random() * 1.4).addScaledVector(normal, 1.5 + Math.random() * 2.5);
      const g = 0.35 + Math.random() * 0.25;
      this.spawn(at, v, 0.02 + Math.random() * 0.035, new Color(g, g * 0.92, g * 0.8), floor, false, 0.5 + Math.random() * 0.4);
    }
    for (let i = 0; i < 3; i++) {
      const v = randomDir().multiplyScalar(3 + Math.random() * 4).addScaledVector(normal, 3);
      this.spawn(at, v, 0.012 + Math.random() * 0.012, new Color(1, 0.75, 0.35), floor, false, 0.25 + Math.random() * 0.2);
    }
  }

  /** A spray of blood from `at`, mostly along `dir`, landing as splats on `floor`. */
  blood(at: Vector3, dir: Vector3, floor: number, amount: number): void {
    for (let i = 0; i < amount; i++) {
      const v = randomDir().multiplyScalar(1.5 + Math.random() * 2.5).addScaledVector(dir, 2 + Math.random() * 5);
      v.y += 1.5;
      const r = 0.35 + Math.random() * 0.2;
      this.spawn(at, v, 0.03 + Math.random() * 0.06, new Color(r, 0.02, 0.02), floor, true, 90);
    }
  }

  /**
   * Chunks of flesh: bigger, darker bits thrown out from `at` that land and
   * stay a while (extra gore).
   */
  gibs(at: Vector3, dir: Vector3, floor: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const v = randomDir().multiplyScalar(2 + Math.random() * 4).addScaledVector(dir, 3 + Math.random() * 6);
      v.y += 3;
      const red = 0.3 + Math.random() * 0.25;
      const colour = Math.random() < 0.25 ? new Color(0.75, 0.55, 0.5) : new Color(red, 0.04, 0.05);
      this.spawn(at, v, 0.06 + Math.random() * 0.1, colour, floor, true, 120);
    }
  }

  /** A fine red mist hanging round the blast (extra gore): lots of tiny, slow, short-lived drops. */
  mist(at: Vector3, floor: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const v = randomDir().multiplyScalar(0.6 + Math.random() * 1.8);
      v.y += 0.6;
      this.spawn(at, v, 0.012 + Math.random() * 0.018, new Color(0.55, 0.03, 0.03), floor, false, 1.2 + Math.random() * 1.2);
    }
  }

  /** Splashes of blood on the ground scattered round `at` (extra gore). */
  splatter(at: Vector3, floor: number, count: number, spread: number): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = spread * Math.sqrt(Math.random());
      const spot = new Vector3(at.x + Math.cos(a) * r, Math.min(at.y, floor + 1), at.z + Math.sin(a) * r);
      this.decal(spot, this.groundAt ? this.groundAt(spot) : floor, 0.15 + Math.random() * 0.35, new Color(0x4a0606), 0.3);
    }
  }

  /** A pool of blood spreading under a body. */
  pool(at: Vector3, floor: number, radius: number): void {
    this.decal(at, floor, radius, new Color(0x3d0505), 0.05);
  }

  /** Flames and a smoke column at `at` (a burning wreck), or just smoke if `smokeOnly`. */
  fire(at: Vector3, size: number, smokeOnly: boolean): Fire {
    const sprites: { sprite: Sprite; age: number; flame: boolean; drift: Vector3 }[] = [];
    const add = (flame: boolean, age: number) => {
      const sprite = new Sprite(
        new SpriteMaterial({
          map: puffTexture(),
          color: flame ? 0xff8a2a : 0x262321,
          transparent: true,
          depthWrite: false,
          blending: flame ? AdditiveBlending : NormalBlending,
          toneMapped: !flame,
        }),
      );
      this.scene.add(sprite);
      sprites.push({ sprite, age, flame, drift: new Vector3((Math.random() - 0.5) * 0.6, 0, (Math.random() - 0.5) * 0.6) });
    };
    if (!smokeOnly) for (let i = 0; i < 7; i++) add(true, Math.random());
    for (let i = 0; i < 12; i++) add(false, (i / 12) * SMOKE_LIFE);
    let stopped = false;
    this.fires.push({
      update: (dt) => {
        for (const p of sprites) {
          p.age += dt;
          if (p.flame) {
            const k = (p.age * 2.2) % 1;
            p.sprite.position.set(at.x + p.drift.x * size, at.y + k * size * 1.2, at.z + p.drift.z * size);
            p.sprite.scale.setScalar(size * (1.1 - 0.7 * k) * (0.8 + Math.random() * 0.4));
            p.sprite.material.opacity = stopped ? 0 : 0.9 * (1 - k);
          } else {
            const t = (p.age % SMOKE_LIFE) / SMOKE_LIFE;
            p.sprite.position.set(at.x + p.drift.x * p.age, at.y + size * 0.6 + t * size * 7, at.z + p.drift.z * p.age);
            p.sprite.scale.setScalar(size * (0.8 + t * 3.5));
            p.sprite.material.opacity = (smokeOnly ? 0.35 : 0.6) * Math.sin(Math.PI * t);
          }
        }
        if (!stopped) return true;
        for (const p of sprites) {
          this.scene.remove(p.sprite);
          p.sprite.material.dispose();
        }
        return false;
      },
    });
    return { stop: () => (stopped = true) };
  }

  update(dt: number): void {
    this.updateBlasts(dt);
    for (let i = this.fires.length - 1; i >= 0; i--) if (!this.fires[i]!.update(dt)) this.fires.splice(i, 1);
    this.flashLevel *= Math.exp(-dt / 0.09);
    if (this.flashLevel >= 1) flashLight.offer(this.flashAt, 0xffb066, this.flashLevel, 0);
    this.updateParticles(dt);
    this.updateDecals(dt);
  }

  private updateBlasts(dt: number): void {
    for (let i = this.blasts.length - 1; i >= 0; i--) {
      const b = this.blasts[i]!;
      b.age += dt;
      const t = b.age;
      for (const f of b.flames) {
        // Each puff swells fast, rises a little, cools from orange to deep red and fades.
        const k = Math.max(0, (t - f.delay) / f.life);
        const swell = 1 - Math.exp(-k * 5);
        f.sprite.position.copy(b.origin).addScaledVector(f.offset, 0.4 + swell).y += k * b.size * 0.4;
        f.sprite.scale.setScalar(Math.max(0.01, f.grow * (0.25 + 0.75 * swell)));
        f.sprite.position.y = Math.max(f.sprite.position.y, b.floor + f.sprite.scale.y * 0.35);
        f.sprite.material.opacity = k >= 1 || t < f.delay ? 0 : 1 - k * k;
        if (f.life > 0.3) f.sprite.material.color.setRGB(1, 0.55 - 0.35 * Math.min(1, k), 0.18 * (1 - Math.min(1, k)));
      }
      for (const p of b.puffs) {
        const k = Math.min(1, t / SMOKE_LIFE);
        p.sprite.position.addScaledVector(p.vel, dt * Math.exp(-t * 1.2));
        p.sprite.position.y += dt * 0.6;
        p.sprite.scale.setScalar(b.size * 0.5 + p.grow * Math.sqrt(k) * 1.6);
        p.sprite.position.y = Math.max(p.sprite.position.y, b.floor + p.sprite.scale.y * 0.3);
        p.sprite.material.opacity = t < 0.12 ? 0 : 0.8 * (1 - k);
      }
      if (t < BLAST_LIFE) continue;
      const sprites = [...b.flames, ...b.puffs].map((p) => p.sprite);
      this.scene.remove(...sprites);
      for (const sprite of sprites) sprite.material.dispose();
      this.blasts.splice(i, 1);
    }
  }

  private spawn(at: Vector3, vel: Vector3, size: number, colour: Color, floor: number, splat: boolean, life: number): void {
    let p = this.particles[this.nextParticle];
    if (!p) {
      p = { alive: false, pos: new Vector3(), vel: new Vector3(), rot: new Euler(), spin: new Vector3(), size: 0, colour: new Color(), floor: 0, landed: false, splat: false, life: 0, fromX: 0, fromZ: 0, checked: false };
      this.particles[this.nextParticle] = p;
    }
    this.nextParticle = (this.nextParticle + 1) % MAX_PARTICLES;
    p.alive = true;
    p.pos.copy(at);
    p.vel.copy(vel);
    p.rot.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    p.spin.copy(randomDir()).multiplyScalar(10);
    p.size = size;
    p.colour.copy(colour);
    p.floor = floor;
    p.landed = false;
    p.splat = splat;
    p.life = life;
    p.fromX = at.x;
    p.fromZ = at.z;
    p.checked = false;
  }

  private updateParticles(dt: number): void {
    let n = 0;
    for (const p of this.particles) {
      if (!p.alive) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.alive = false;
        continue;
      }
      if (!p.landed) {
        p.vel.y -= 9.81 * dt;
        p.vel.multiplyScalar(Math.exp(-0.4 * dt));
        p.pos.addScaledVector(p.vel, dt);
        p.rot.x += p.spin.x * dt;
        p.rot.y += p.spin.y * dt;
        p.rot.z += p.spin.z * dt;
        // Flown clear of where it started (off a window sill, a roof edge): find the real ground under it first.
        if (p.pos.y <= p.floor + p.size * 0.5 && !p.checked && this.groundAt && Math.hypot(p.pos.x - p.fromX, p.pos.z - p.fromZ) > 0.3) {
          p.checked = true;
          p.floor = this.groundAt(p.pos);
        }
        if (p.pos.y < p.floor - 2) p.floor = p.pos.y; // never fall forever
        if (p.pos.y <= p.floor + p.size * 0.5) {
          p.landed = true;
          p.pos.y = p.floor + (p.splat ? 0.015 : p.size * 0.5);
          if (p.splat) p.rot.set(0, Math.random() * 6, 0);
        }
      }
      // A landed blood drop flattens into a splat a few times its size.
      if (p.splat && p.landed) s.set(p.size * 3, 0.01, p.size * 3);
      else s.setScalar(p.size);
      m.compose(p.pos, q.setFromEuler(p.rot), s);
      this.bits.setMatrixAt(n, m);
      this.bits.setColorAt(n, p.colour);
      n++;
    }
    this.bits.count = n;
    this.bits.visible = n > 0;
    if (n) resend(this.bits, n);
  }

  private decal(at: Vector3, floor: number, radius: number, colour: Color, startFraction = 1): void {
    const d: Decal = { pos: new Vector3(at.x, floor + 0.02 + Math.random() * 0.01, at.z), yaw: Math.random() * 6, radius: radius * startFraction, target: radius, colour };
    this.decals[this.nextDecal] = d;
    this.nextDecal = (this.nextDecal + 1) % MAX_DECALS;
  }

  private updateDecals(dt: number): void {
    // Nothing to send unless one is new or still spreading.
    const n = this.decals.length;
    this.decalMesh.visible = n > 0;
    if (!n || (this.decalMesh.count === n && this.decals.every((d) => d.sent && d.target - d.radius < 0.001))) return;
    this.decals.forEach((d, i) => {
      d.radius += (d.target - d.radius) * (1 - Math.exp(-dt / 2.5));
      m.compose(d.pos, q.setFromAxisAngle(UP, d.yaw), s.set(d.radius, 1, d.radius));
      this.decalMesh.setMatrixAt(i, m);
      this.decalMesh.setColorAt(i, d.colour);
      d.sent = true;
    });
    this.decalMesh.count = this.decals.length;
    resend(this.decalMesh, n);
  }
}

/** Send only the first `n` of a list, not all of its (mostly empty) room. */
function resend(mesh: InstancedMesh, n: number): void {
  for (const [a, w] of [[mesh.instanceMatrix, 16], [mesh.instanceColor, 3]] as const) {
    if (!a) continue;
    a.clearUpdateRanges();
    a.addUpdateRange(0, n * w);
    a.needsUpdate = true;
  }
}

/** White blotch fading to transparent with an irregular edge; decals tint it by instance colour. */
function stainTexture(): CanvasTexture {
  const size = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const g = cv.getContext('2d');
  if (!g) throw new Error('2D canvas unavailable');
  const c = size / 2;
  for (let i = 0; i < 26; i++) {
    const a = Math.random() * Math.PI * 2;
    const d = Math.random() * c * 0.45;
    const r = c * (0.25 + Math.random() * 0.3);
    const grad = g.createRadialGradient(c + Math.cos(a) * d, c + Math.sin(a) * d, 0, c + Math.cos(a) * d, c + Math.sin(a) * d, r);
    grad.addColorStop(0, 'rgba(255,255,255,0.35)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
  }
  return new CanvasTexture(cv);
}

function randomDir(): Vector3 {
  const u = Math.random() * 2 - 1;
  const a = Math.random() * Math.PI * 2;
  const r = Math.sqrt(1 - u * u);
  return new Vector3(r * Math.cos(a), u, r * Math.sin(a));
}
