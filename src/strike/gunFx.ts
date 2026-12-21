import {
  AdditiveBlending,
  BoxGeometry,
  CylinderGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  Sprite,
  SpriteMaterial,
  Vector3,
  type Scene,
} from 'three';
import { flashLight } from './flashLight';
import { flashTexture } from './gunfire';

/*
 * The rifle's show: muzzle flash (a bright star with a longer jet of flame
 * ahead of it and a flicker of light on everything round about), tracers
 * streaking to where each round lands, brass casings flicked out of the
 * ejection port that bounce and roll, and the green aiming laser with its dot.
 * Used for your own shots and for other players' in co-op.
 */

const TRACER_SPEED = 520;
const Z = new Vector3(0, 0, 1);
const tmp = new Vector3();
const q = new Quaternion();
const up = new Vector3(0, 1, 0);
const one = new Vector3(1, 1, 1);
const lie = new Matrix4();
const hidden = new Matrix4().makeScale(0, 0, 0);
/** How many spent cases can lie about at once, and for how long (s). */
const GROUND_CASES = 240;
const GROUND_LIFE = 150;

interface Flash {
  star: Sprite;
  jet: Sprite;
  life: number;
}

interface Tracer {
  mesh: Mesh;
  vel: Vector3;
  life: number;
}

interface Casing {
  mesh: Mesh;
  vel: Vector3;
  spin: Vector3;
  floor: number;
  life: number;
}

export class GunFx {
  private readonly flashes: Flash[] = [];
  private readonly tracers: Tracer[] = [];
  private readonly casings: Casing[] = [];
  /** Spent cases lying where they landed: one instanced draw for all of them, oldest reused first. */
  private readonly ground: InstancedMesh;
  private readonly groundBorn: number[] = [];
  private groundNext = 0;
  private clock = 0;
  private readonly lightAt = new Vector3();
  private lightLevel = 0;
  private readonly beam: Mesh;
  private readonly dot: Sprite;

  constructor(scene: Scene) {
    flashLight.addTo(scene);
    const tex = flashTexture();
    const flashMat = () =>
      new SpriteMaterial({ map: tex, color: 0xffe0a0, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false });
    for (let i = 0; i < 8; i++) {
      const star = new Sprite(flashMat());
      const jet = new Sprite(flashMat());
      star.visible = jet.visible = false;
      scene.add(star, jet);
      this.flashes.push({ star, jet, life: 0 });
    }
    // Long, thin and additive: a streak of light rather than a solid stick.
    const tracerGeo = new BoxGeometry(0.022, 0.022, 4);
    const tracerMat = new MeshBasicMaterial({ color: 0xffc860, transparent: true, opacity: 0.9, blending: AdditiveBlending, depthWrite: false, toneMapped: false });
    for (let i = 0; i < 24; i++) {
      const mesh = new Mesh(tracerGeo, tracerMat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      scene.add(mesh);
      this.tracers.push({ mesh, vel: new Vector3(), life: 0 });
    }
    const caseGeo = new CylinderGeometry(0.0048, 0.0048, 0.045, 8).rotateZ(Math.PI / 2);
    const brass = new MeshStandardMaterial({ color: 0xd4a94e, metalness: 0.75, roughness: 0.28 });
    for (let i = 0; i < 40; i++) {
      const mesh = new Mesh(caseGeo, brass);
      mesh.visible = false;
      scene.add(mesh);
      this.casings.push({ mesh, vel: new Vector3(), spin: new Vector3(), floor: 0, life: 0 });
    }
    this.ground = new InstancedMesh(caseGeo, brass, GROUND_CASES);
    this.ground.frustumCulled = false;
    this.ground.count = 0;
    for (let i = 0; i < GROUND_CASES; i++) {
      this.ground.setMatrixAt(i, hidden);
      this.groundBorn.push(-1e9);
    }
    scene.add(this.ground);
    this.beam = new Mesh(
      new BoxGeometry(0.004, 0.004, 1).translate(0, 0, 0.5),
      new MeshBasicMaterial({ color: 0x40ff70, transparent: true, opacity: 0.35, blending: AdditiveBlending, depthWrite: false, toneMapped: false }),
    );
    this.beam.visible = false;
    this.beam.frustumCulled = false;
    this.dot = new Sprite(new SpriteMaterial({ map: tex, color: 0x50ff80, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false }));
    this.dot.visible = false;
    scene.add(this.beam, this.dot);
  }

  /** A round fired from `muzzle` that lands at `end`: flash, light and a tracer. */
  /** Told about every round fired (to scare the pigeons). */
  onShot: ((at: Vector3) => void) | null = null;

  shot(muzzle: Vector3, end: Vector3, flashScale = 1, tracer = true): void {
    this.onShot?.(muzzle);
    const dir = tmp.copy(end).sub(muzzle);
    const dist = dir.length();
    dir.divideScalar(dist || 1);
    // flashScale 0: no flash at all (a shotgun's other pellets).
    const f = flashScale > 0 ? (this.flashes.find((x) => x.life <= 0) ?? this.flashes[0]!) : null;
    if (f) this.flash(f, muzzle, dir, flashScale);
    if (tracer && dist > 3) {
      const t = this.tracers.find((x) => x.life <= 0) ?? this.tracers[0]!;
      t.vel.copy(dir).multiplyScalar(TRACER_SPEED);
      t.mesh.position.copy(muzzle).addScaledVector(dir, 2.6);
      t.mesh.quaternion.setFromUnitVectors(Z, dir);
      t.life = Math.max(0.02, (dist - 4.6) / TRACER_SPEED);
      t.mesh.visible = true;
    }
  }

  private flash(f: Flash, muzzle: Vector3, dir: Vector3, flashScale: number): void {
    f.life = 0.045;
    f.star.position.copy(muzzle).addScaledVector(dir, 0.04);
    f.star.scale.setScalar((0.32 + Math.random() * 0.22) * flashScale);
    f.star.material.rotation = Math.random() * Math.PI;
    f.jet.position.copy(muzzle).addScaledVector(dir, 0.2 * flashScale);
    f.jet.scale.setScalar((0.22 + Math.random() * 0.18) * flashScale);
    f.jet.material.rotation = Math.random() * Math.PI;
    f.star.visible = f.jet.visible = true;
    this.lightAt.copy(muzzle).addScaledVector(dir, 0.3);
    this.lightLevel = 9 * Math.min(1, flashScale);
  }

  /** A spent case flicked out of the port at `port`, up and to the right (`right`). */
  eject(port: Vector3, right: Vector3, floor: number): void {
    const c = this.casings.find((x) => x.life <= 0) ?? this.casings.reduce((a, b) => (a.life < b.life ? a : b));
    c.mesh.position.copy(port);
    c.vel.copy(right).multiplyScalar(2.2 + Math.random() * 1.2);
    c.vel.y += 1.6 + Math.random() * 1.0;
    c.vel.x += (Math.random() - 0.5) * 0.6;
    c.vel.z += (Math.random() - 0.5) * 0.6;
    c.spin.set(Math.random() * 30 - 15, Math.random() * 40 - 20, Math.random() * 30 - 15);
    c.floor = floor;
    c.life = 4;
    c.mesh.visible = true;
  }

  /** Leave a spent case lying on the ground (on its side, at a random heading). */
  private settle(c: Casing): void {
    c.life = 0;
    c.mesh.visible = false;
    const i = this.groundNext;
    this.groundNext = (i + 1) % GROUND_CASES;
    this.ground.count = Math.max(this.ground.count, i + 1);
    q.setFromAxisAngle(up, Math.random() * Math.PI * 2);
    lie.compose(tmp.set(c.mesh.position.x, c.floor + 0.0048, c.mesh.position.z), q, one);
    this.ground.setMatrixAt(i, lie);
    this.ground.instanceMatrix.needsUpdate = true;
    this.groundBorn[i] = this.clock;
  }

  /** The laser's colour (beam, and the dot where it lands). */
  setLaserColour(beam: number, dot: number): void {
    (this.beam.material as MeshBasicMaterial).color.setHex(beam);
    this.dot.material.color.setHex(dot);
  }

  /** The aiming laser from `from` to `to` (null hides it). */
  laser(from: Vector3 | null, to: Vector3): void {
    if (!from) {
      this.beam.visible = this.dot.visible = false;
      return;
    }
    const d = from.distanceTo(to);
    this.beam.position.copy(from);
    this.beam.quaternion.setFromUnitVectors(Z, tmp.copy(to).sub(from).divideScalar(d || 1));
    this.beam.scale.set(1, 1, d);
    this.dot.position.copy(to).addScaledVector(tmp, -0.03);
    this.dot.scale.setScalar(0.05 + d * 0.0012);
    this.beam.visible = this.dot.visible = true;
  }

  update(dt: number): void {
    for (const f of this.flashes) {
      if (f.life <= 0) continue;
      f.life -= dt;
      if (f.life <= 0) f.star.visible = f.jet.visible = false;
    }
    for (const t of this.tracers) {
      if (t.life <= 0) continue;
      t.life -= dt;
      t.mesh.position.addScaledVector(t.vel, dt);
      if (t.life <= 0) t.mesh.visible = false;
    }
    for (const c of this.casings) {
      if (c.life <= 0) continue;
      c.life -= dt;
      c.vel.y -= 9.81 * dt;
      c.mesh.position.addScaledVector(c.vel, dt);
      c.mesh.quaternion.multiply(q.setFromAxisAngle(tmp.copy(c.spin).normalize(), c.spin.length() * dt));
      if (c.mesh.position.y < c.floor + 0.005) {
        c.mesh.position.y = c.floor + 0.005;
        // Come to rest: lie it on its side where it stopped, and leave it there.
        if (Math.abs(c.vel.y) <= 0.6 && Math.hypot(c.vel.x, c.vel.z) < 0.25) {
          this.settle(c);
          continue;
        }
        // Bounce with a tinkle of lost energy, then roll to a stop.
        c.vel.y = Math.abs(c.vel.y) > 0.6 ? -c.vel.y * 0.35 : 0;
        c.vel.x *= 0.55;
        c.vel.z *= 0.55;
        c.spin.multiplyScalar(0.5);
      }
      if (c.life <= 0) {
        c.mesh.visible = false;
        if (c.mesh.position.y < c.floor + 0.05) this.settle(c);
      }
    }
    // Old cases go after a couple of minutes.
    this.clock += dt;
    for (let i = 0; i < this.ground.count; i++) {
      if (this.groundBorn[i]! > -1e8 && this.clock - this.groundBorn[i]! > GROUND_LIFE) {
        this.groundBorn[i] = -1e9;
        this.ground.setMatrixAt(i, hidden);
        this.ground.instanceMatrix.needsUpdate = true;
      }
    }
    this.lightLevel *= Math.exp(-dt / 0.025);
    if (this.lightLevel >= 0.05) flashLight.offer(this.lightAt, 0xffb860, this.lightLevel, 16);
  }
}
