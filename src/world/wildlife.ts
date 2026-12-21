import {
  BoxGeometry,
  Color,
  Euler,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Scene,
} from 'three';
import type { Person } from '../strike/person';

/**
 * Life about town: dogs walked on leads by some of the townspeople, and
 * flocks of pigeons pecking about on the pavements that burst into the air
 * at gunfire or a blast, circle off and settle again somewhere nearby.
 *
 * Everything is instanced (one draw per kind of part), so a few dozen birds
 * and a handful of dogs cost about a dozen draws in all.
 */

const DOGS = 9;
const FLOCKS = 7;
const PER_FLOCK = 9;
const BIRDS = FLOCKS * PER_FLOCK;
/** Pigeons take off from gunfire this close (m), from a blast twice as far. */
const SCARE = 45;

const DOG_COATS = [0x3a2a1c, 0xc8a070, 0x1c1a18, 0xe6dccb, 0x7a5636, 0x8d8a84, 0xa8622e];
const PIGEON = [0x7d828c, 0x6e737c, 0x8a8f98, 0x5f646c, 0x9aa0a8];

interface Dog {
  owner: Person | null;
  pos: Vector3;
  heading: number;
  speed: number;
  phase: number;
  side: number;
  size: number;
  /** Off its lead (owner gone): where it's trotting to, and how long until it picks somewhere new. */
  roam: Vector3;
  roamFor: number;
}

interface Bird {
  pos: Vector3;
  vel: Vector3;
  heading: number;
  home: Vector3;
  /** 'ground' pecking about, 'fly' off in the air, 'land' gliding back down. */
  state: 'ground' | 'fly' | 'land';
  t: number;
  phase: number;
  flock: number;
}

const m = new Matrix4();
const q = new Quaternion();
const tmp = new Vector3();
const tmp2 = new Vector3();
const scl = new Vector3();
const UP = new Vector3(0, 1, 0);
const FWD = new Vector3(0, 0, 1);
const hidden = new Matrix4().makeScale(0, 0, 0);
const base = new Matrix4();
const local = new Matrix4();
const q2 = new Quaternion();
const e = new Euler();
const lp = new Vector3();
const ls = new Vector3();

function part(scene: Scene, geo: BufferGeometry, count: number, mat: MeshStandardMaterial): InstancedMesh {
  const im = new InstancedMesh(geo, mat, count);
  im.frustumCulled = false;
  im.castShadow = true;
  for (let i = 0; i < count; i++) im.setMatrixAt(i, hidden);
  scene.add(im);
  return im;
}

export class Wildlife {
  private readonly dogs: Dog[] = [];
  private readonly birds: Bird[] = [];
  private readonly dogBody: InstancedMesh;
  private readonly dogHead: InstancedMesh;
  private readonly dogSnout: InstancedMesh;
  private readonly dogEar: InstancedMesh;
  private readonly dogLeg: InstancedMesh;
  private readonly dogTail: InstancedMesh;
  private readonly lead: InstancedMesh;
  private readonly birdBody: InstancedMesh;
  private readonly birdHead: InstancedMesh;
  private readonly birdWing: InstancedMesh;
  private readonly birdTail: InstancedMesh;
  private started = false;
  private visible = true;

  constructor(
    scene: Scene,
    /** The ground's height at (x, z), roads and pavements included. */
    private readonly groundAt: (x: number, z: number, near: number) => number,
    /** Open sky above (x, y, z): not indoors, and not right against a wall. */
    private readonly outdoors: (x: number, y: number, z: number) => boolean,
  ) {
    const fur = new MeshStandardMaterial({ roughness: 0.95 });
    const feathers = new MeshStandardMaterial({ roughness: 0.85 });
    const dark = new MeshStandardMaterial({ color: 0x222222, roughness: 0.6 });
    const leadMat = new MeshStandardMaterial({ color: 0xb02424, roughness: 0.7 });
    this.dogBody = part(scene, new BoxGeometry(0.22, 0.2, 0.55), DOGS, fur);
    this.dogHead = part(scene, new BoxGeometry(0.16, 0.16, 0.17), DOGS, fur);
    this.dogSnout = part(scene, new BoxGeometry(0.09, 0.08, 0.1), DOGS, dark);
    this.dogEar = part(scene, new BoxGeometry(0.04, 0.08, 0.05), DOGS * 2, fur);
    this.dogLeg = part(scene, new BoxGeometry(0.055, 0.24, 0.055).translate(0, -0.12, 0), DOGS * 4, fur);
    this.dogTail = part(scene, new BoxGeometry(0.035, 0.035, 0.2).translate(0, 0, 0.1), DOGS, fur);
    this.lead = part(scene, new BoxGeometry(0.012, 0.012, 1).translate(0, 0, 0.5), DOGS, leadMat);
    this.birdBody = part(scene, new BoxGeometry(0.11, 0.1, 0.22), BIRDS, feathers);
    this.birdHead = part(scene, new BoxGeometry(0.06, 0.065, 0.07), BIRDS, feathers);
    this.birdWing = part(scene, new BoxGeometry(0.2, 0.012, 0.13).translate(0.1, 0, 0), BIRDS * 2, feathers);
    this.birdTail = part(scene, new BoxGeometry(0.08, 0.012, 0.09).translate(0, 0, 0.045), BIRDS, feathers);
    this.lead.castShadow = false;
    const c = new Color();
    for (let i = 0; i < DOGS; i++) {
      const coat = DOG_COATS[i % DOG_COATS.length]!;
      for (const im of [this.dogBody, this.dogHead, this.dogTail]) im.setColorAt(i, c.setHex(coat));
      for (let k = 0; k < 2; k++) this.dogEar.setColorAt(i * 2 + k, c.setHex(coat).multiplyScalar(0.75));
      for (let k = 0; k < 4; k++) this.dogLeg.setColorAt(i * 4 + k, c.setHex(coat));
    }
    for (let i = 0; i < BIRDS; i++) {
      const g = PIGEON[i % PIGEON.length]!;
      this.birdBody.setColorAt(i, c.setHex(g));
      this.birdHead.setColorAt(i, c.setHex(i % 3 === 0 ? 0x4f6f66 : 0x535963));
      this.birdTail.setColorAt(i, c.setHex(g).multiplyScalar(0.6));
      for (let k = 0; k < 2; k++) this.birdWing.setColorAt(i * 2 + k, c.setHex(g).multiplyScalar(0.9));
    }
  }

  /** Hide everything (zombie mode, the arenas). */
  show(on: boolean): void {
    this.visible = on;
    for (const im of [this.dogBody, this.dogHead, this.dogSnout, this.dogEar, this.dogLeg, this.dogTail, this.lead, this.birdBody, this.birdHead, this.birdWing, this.birdTail]) im.visible = on;
  }

  /** Gunfire (or a blast, `blast`) at `at`: nearby pigeons take to the air. */
  scare(at: Vector3, blast = false): void {
    const r = blast ? SCARE * 2 : SCARE;
    for (const b of this.birds) {
      if (b.state === 'fly') continue;
      if (Math.hypot(b.pos.x - at.x, b.pos.z - at.z) > r) continue;
      this.takeOff(b, at);
    }
  }

  private takeOff(b: Bird, from: Vector3): void {
    b.state = 'fly';
    b.t = 8 + Math.random() * 10;
    // Away from the noise and up, each a little differently.
    const away = Math.atan2(b.pos.x - from.x, b.pos.z - from.z) + (Math.random() - 0.5) * 1.2;
    const sp = 6 + Math.random() * 3;
    b.vel.set(Math.sin(away) * sp, 4 + Math.random() * 3, Math.cos(away) * sp);
  }

  /** Pick the dog owners and the flocks' spots from where the townspeople are. */
  private start(people: Person[]): void {
    const civs = people.filter((p) => p.side === 'civilian' && p.alive);
    if (civs.length < 4) return;
    this.started = true;
    let seed = 777;
    const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    // Dogs: with people who are out walking (they're moving), else anyone.
    const moving = civs.filter((p) => p.velocity.lengthSq() > 0.05);
    const pool = (moving.length >= DOGS ? moving : civs).slice();
    for (let i = 0; i < DOGS && pool.length; i++) {
      const owner = pool.splice(Math.floor(rand() * pool.length), 1)[0]!;
      const size = 0.75 + rand() * 0.55;
      this.dogs.push({ owner, pos: owner.at.clone(), heading: 0, speed: 0, phase: rand() * 6, side: rand() < 0.5 ? -1 : 1, size, roam: owner.at.clone(), roamFor: 0 });
    }
    // Flocks: where some of the townspeople are, a few metres to one side.
    for (let f = 0, tries = 0; f < FLOCKS && tries < 200; tries++) {
      const p = civs[Math.floor(rand() * civs.length)]!;
      const cx = p.at.x + (rand() - 0.5) * 8;
      const cz = p.at.z + (rand() - 0.5) * 8;
      const cy = this.groundAt(cx, cz, p.at.y);
      if (!this.outdoors(cx, cy, cz)) continue;
      f++;
      for (let i = 0; i < PER_FLOCK; i++) {
        const x = cx + (rand() - 0.5) * 4;
        const z = cz + (rand() - 0.5) * 4;
        const home = new Vector3(x, this.groundAt(x, z, p.at.y), z);
        this.birds.push({ pos: home.clone(), vel: new Vector3(), heading: rand() * 6.28, home, state: 'ground', t: rand() * 3, phase: rand() * 6, flock: f - 1 });
      }
    }
  }

  update(dt: number, people: Person[], camera: Vector3): void {
    if (!this.visible) return;
    if (!this.started) {
      this.start(people);
      if (!this.started) return;
    }
    this.updateDogs(dt, camera);
    this.updateBirds(dt);
  }

  private updateDogs(dt: number, camera: Vector3): void {
    this.dogs.forEach((d, i) => {
      if (d.owner && !d.owner.alive) d.owner = null;
      const o = d.owner;
      let want: Vector3;
      if (o) {
        // At heel: beside and a little ahead of the owner's feet, on the side it walks.
        const v = o.velocity;
        const ov = Math.hypot(v.x, v.z);
        const h = ov > 0.2 ? Math.atan2(v.x, v.z) : d.heading;
        want = tmp.set(o.at.x + Math.cos(h) * 0.65 * d.side + Math.sin(h) * 0.45, o.at.y, o.at.z - Math.sin(h) * 0.65 * d.side + Math.cos(h) * 0.45);
      } else {
        // Off the lead: trot between spots near where it was.
        d.roamFor -= dt;
        if (d.roamFor <= 0) {
          d.roamFor = 4 + Math.random() * 6;
          d.roam.set(d.pos.x + (Math.random() - 0.5) * 14, d.pos.y, d.pos.z + (Math.random() - 0.5) * 14);
        }
        want = d.roam;
      }
      const dx = want.x - d.pos.x;
      const dz = want.z - d.pos.z;
      const dist = Math.hypot(dx, dz);
      const target = dist < 0.12 ? 0 : Math.min(o ? 6 : 2.2, dist * 2.2);
      d.speed += (target - d.speed) * Math.min(1, dt * 6);
      if (dist > 0.05) {
        const h = Math.atan2(dx, dz);
        let dh = h - d.heading;
        dh = Math.atan2(Math.sin(dh), Math.cos(dh));
        d.heading += dh * Math.min(1, dt * (d.speed > 0.3 ? 8 : 2));
      }
      d.pos.x += Math.sin(d.heading) * d.speed * dt;
      d.pos.z += Math.cos(d.heading) * d.speed * dt;
      // Teleport back to heel if it's got stuck far behind (round a wall).
      if (o && dist > 6) d.pos.set(want.x, want.y, want.z);
      const gy = this.groundAt(d.pos.x, d.pos.z, o ? o.at.y : d.pos.y);
      d.pos.y = gy;
      d.phase += dt * (2 + d.speed * 4.5);
      this.drawDog(i, d, camera);
      // The lead, from the collar up to the owner's hand.
      if (o) {
        const s = d.size;
        tmp2.set(d.pos.x + Math.sin(d.heading) * 0.3 * s, d.pos.y + 0.42 * s, d.pos.z + Math.cos(d.heading) * 0.3 * s);
        const hand = tmp.set(o.at.x, o.at.y + 0.85, o.at.z);
        const len = tmp2.distanceTo(hand);
        q.setFromUnitVectors(FWD, lp.copy(hand).sub(tmp2).normalize());
        this.lead.setMatrixAt(i, m.compose(tmp2, q, scl.set(1, 1, len)));
      } else this.lead.setMatrixAt(i, hidden);
    });
    for (const im of [this.dogBody, this.dogHead, this.dogSnout, this.dogEar, this.dogLeg, this.dogTail, this.lead]) im.instanceMatrix.needsUpdate = true;
  }

  private drawDog(i: number, d: Dog, camera: Vector3): void {
    const s = d.size;
    const far = Math.hypot(d.pos.x - camera.x, d.pos.z - camera.z) > 160;
    base.compose(d.pos, q.setFromAxisAngle(UP, d.heading), scl.set(s, s, s));
    const put = (im: InstancedMesh, k: number, x: number, y: number, z: number, rx = 0, ry = 0, sx = 1, sy = 1, sz = 1) => {
      if (far) return im.setMatrixAt(k, hidden);
      local.compose(lp.set(x, y, z), q2.setFromEuler(e.set(rx, ry, 0, 'XYZ')), ls.set(sx, sy, sz));
      im.setMatrixAt(k, m.multiplyMatrices(base, local));
    };
    const run = Math.min(1, d.speed / 3);
    const bob = Math.abs(Math.sin(d.phase)) * 0.02 * run;
    put(this.dogBody, i, 0, 0.36 + bob, 0);
    const look = d.speed < 0.2 ? Math.sin(d.phase * 0.3) * 0.5 : 0;
    put(this.dogHead, i, 0, 0.5 + bob, 0.33, 0, look);
    put(this.dogSnout, i, Math.sin(look) * 0.1, 0.47 + bob, 0.33 + Math.cos(look) * 0.12);
    put(this.dogEar, i * 2, -0.055, 0.6 + bob, 0.31, -0.3);
    put(this.dogEar, i * 2 + 1, 0.055, 0.6 + bob, 0.31, -0.3);
    const swing = Math.sin(d.phase) * 0.7 * run;
    put(this.dogLeg, i * 4, -0.075, 0.27, 0.2, swing);
    put(this.dogLeg, i * 4 + 1, 0.075, 0.27, 0.2, -swing);
    put(this.dogLeg, i * 4 + 2, -0.075, 0.27, -0.2, -swing);
    put(this.dogLeg, i * 4 + 3, 0.075, 0.27, -0.2, swing);
    // Tail up and wagging.
    put(this.dogTail, i, 0, 0.44 + bob, -0.27, 0.7, Math.PI + Math.sin(d.phase * 3) * 0.5);
  }

  private updateBirds(dt: number): void {
    this.birds.forEach((b, i) => {
      if (b.state === 'ground') {
        // Peck and shuffle about.
        b.t -= dt;
        if (b.t <= 0) {
          b.t = 0.6 + Math.random() * 2.5;
          b.heading += (Math.random() - 0.5) * 2;
          b.vel.set(Math.sin(b.heading), 0, Math.cos(b.heading)).multiplyScalar(Math.random() < 0.5 ? 0.35 : 0);
        }
        // Don't wander off: drift back toward home.
        b.vel.x += (b.home.x - b.pos.x) * 0.05 * dt;
        b.vel.z += (b.home.z - b.pos.z) * 0.05 * dt;
        b.pos.addScaledVector(b.vel, dt);
        b.pos.y = b.home.y;
        b.phase += dt * 6;
      } else if (b.state === 'fly') {
        b.t -= dt;
        // Climb away, then circle round in a wide loop.
        b.vel.y += (b.t > 5 ? 1.5 : -0.4) * dt;
        b.vel.y = Math.max(-1, Math.min(6, b.vel.y));
        const turn = 0.35 * dt;
        const c = Math.cos(turn);
        const s = Math.sin(turn);
        const vx = b.vel.x * c - b.vel.z * s;
        b.vel.z = b.vel.x * s + b.vel.z * c;
        b.vel.x = vx;
        b.pos.addScaledVector(b.vel, dt);
        if (b.pos.y > b.home.y + 28) b.vel.y = Math.min(b.vel.y, 0);
        b.heading = Math.atan2(b.vel.x, b.vel.z);
        b.phase += dt * 26;
        if (b.t <= 0) b.state = 'land';
      } else {
        // Glide back down to the flock's spot (moved a little each time).
        tmp.copy(b.home).sub(b.pos);
        const d = tmp.length();
        if (d < 0.4) {
          b.state = 'ground';
          b.pos.copy(b.home);
          b.vel.set(0, 0, 0);
          b.t = 1;
        } else {
          tmp.multiplyScalar(Math.min(7, d * 1.2) / d);
          b.vel.lerp(tmp, Math.min(1, dt * 1.5));
          b.pos.addScaledVector(b.vel, dt);
          b.heading = Math.atan2(b.vel.x, b.vel.z);
          b.phase += dt * (d < 4 ? 30 : 10);
        }
      }
      this.drawBird(i, b);
    });
    for (const im of [this.birdBody, this.birdHead, this.birdWing, this.birdTail]) im.instanceMatrix.needsUpdate = true;
  }

  private drawBird(i: number, b: Bird): void {
    const air = b.state !== 'ground';
    const pitch = air ? -Math.atan2(b.vel.y, Math.hypot(b.vel.x, b.vel.z)) * 0.6 : 0;
    base.compose(b.pos, q.setFromEuler(e.set(pitch, b.heading, 0, 'YXZ')), scl.set(1, 1, 1));
    const put = (im: InstancedMesh, k: number, x: number, y: number, z: number, rx = 0, rz = 0) => {
      local.compose(lp.set(x, y, z), q2.setFromEuler(e.set(rx, 0, rz, 'XYZ')), ls.set(1, 1, 1));
      im.setMatrixAt(k, m.multiplyMatrices(base, local));
    };
    const peck = !air && Math.sin(b.phase) > 0.6 ? 0.5 : 0;
    put(this.birdBody, i, 0, 0.09, 0, air ? 0 : -0.2);
    put(this.birdHead, i, 0, 0.16 - peck * 0.08, 0.11 + peck * 0.03, peck);
    put(this.birdTail, i, 0, 0.09, -0.12, 0.2);
    // Wings folded on the ground; beating in the air.
    const flap = air ? Math.sin(b.phase) * 0.9 : 0;
    if (air) {
      put(this.birdWing, i * 2, 0.04, 0.12, 0.01, 0, flap);
      put(this.birdWing, i * 2 + 1, -0.04, 0.12, 0.01, 0, Math.PI - flap);
    } else {
      put(this.birdWing, i * 2, 0.05, 0.11, -0.03, 0, -1.45);
      put(this.birdWing, i * 2 + 1, -0.05, 0.11, -0.03, 0, Math.PI + 1.45);
    }
  }
}
