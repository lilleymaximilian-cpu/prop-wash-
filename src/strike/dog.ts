import RAPIER from '@dimforge/rapier3d-compat';
import { Color, Matrix4, Mesh, MeshLambertMaterial, Quaternion, Scene, Vector3 } from 'three';
import { GROUP } from '../physics/collision';
import { StaticBuilder } from '../world/builder';

const WHITE = 0xf4f2ec;
const SHADE = 0xdedad0;
const BLACK = 0x161412;
const PINK = 0xd98a8a;
/** Collision box half-size: body, head and legs. */
const HALF: [number, number, number] = [0.2, 0.1, 0.09];
/** Where the dog sits in the carrier's arms, in the torso's frame (−Z is forward). */
const CARRY = new Matrix4().compose(
  new Vector3(0.02, 0.27, -0.25),
  new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -0.35),
  new Vector3(1, 1, 1),
);
const BLOOD = new Color(0xb03030);

const ONE = new Vector3(1, 1, 1);
const tmp = new Vector3();
const q = new Quaternion();

/**
 * A small white dog, carried in someone's arms. While its owner lives it
 * rides in front of their chest; when a blast kills them it dies too and is
 * thrown as a small physics body, bloodied. It comes back with its owner.
 */
export class Dog {
  readonly mesh: Mesh;
  dead = false;
  private body: RAPIER.RigidBody | null = null;
  private readonly material: MeshLambertMaterial;

  constructor(
    scene: Scene,
    private readonly world: RAPIER.World,
  ) {
    const b = new StaticBuilder(null, 23);
    b.setFrame(0, 0, 0);
    drawDog(b);
    this.mesh = b.build();
    this.mesh.castShadow = true;
    this.mesh.matrixAutoUpdate = false;
    this.material = this.mesh.material as MeshLambertMaterial;
    scene.add(this.mesh);
  }

  /** Alive: ride along in the arms, given the carrier's torso frame. */
  carry(torso: Matrix4): void {
    this.mesh.matrix.multiplyMatrices(torso, CARRY);
    this.mesh.matrixWorldNeedsUpdate = true;
  }

  /** Killed with its owner: thrown away from the blast at `from`. Returns where it was. */
  kill(from: Vector3, speed: number, out: Vector3, bloodied = true): Vector3 {
    this.dead = true;
    this.material.color.set(0xffffff).lerp(BLOOD, bloodied ? 0.3 : 0);
    out.setFromMatrixPosition(this.mesh.matrix);
    q.setFromRotationMatrix(this.mesh.matrix);
    this.body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(out.x, out.y, out.z).setRotation(q).setCcdEnabled(true).setAngularDamping(0.5),
    );
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(...HALF).setDensity(300).setCollisionGroups(GROUP.debris), this.body);
    const away = tmp.copy(out).sub(from).setY(0).normalize();
    this.body.setLinvel({ x: away.x * speed * 0.8, y: 3 + speed * 0.5, z: away.z * speed * 0.8 }, true);
    this.body.setAngvel({ x: (Math.random() - 0.5) * 12, y: (Math.random() - 0.5) * 8, z: (Math.random() - 0.5) * 12 }, true);
    return out;
  }

  /** Where it is now (world). */
  position(out: Vector3): Vector3 {
    return out.setFromMatrixPosition(this.mesh.matrix);
  }

  /** Dead: follow the physics body. */
  update(): void {
    if (!this.body) return;
    const p = this.body.translation();
    const r = this.body.rotation();
    this.mesh.matrix.compose(tmp.set(p.x, p.y, p.z), q.set(r.x, r.y, r.z, r.w), ONE);
    this.mesh.matrixWorldNeedsUpdate = true;
  }

  /** Back in its owner's arms, clean. */
  revive(): void {
    this.dead = false;
    this.material.color.set(0xffffff);
    if (this.body) this.world.removeRigidBody(this.body);
    this.body = null;
  }
}

/**
 * A small fluffy white dog, nose along +X: body, chest ruff, head with snout,
 * black nose and eyes, pink tongue, floppy ears, four legs and a curled tail.
 */
function drawDog(b: StaticBuilder): void {
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, colour: number, rollDeg = 0) =>
    b.box(x, y, z, w, h, d, colour, { collide: false, rollDeg });
  box(0, 0, 0, 0.3, 0.15, 0.15, WHITE); // body
  box(0.13, 0.02, 0, 0.08, 0.17, 0.17, SHADE); // chest ruff
  box(0.22, 0.09, 0, 0.12, 0.12, 0.12, WHITE); // head
  box(0.3, 0.065, 0, 0.07, 0.055, 0.065, SHADE); // snout
  box(0.336, 0.08, 0, 0.018, 0.022, 0.026, BLACK); // nose
  box(0.31, 0.03, 0.01, 0.03, 0.006, 0.022, PINK); // tongue
  for (const s of [-1, 1]) {
    box(0.278, 0.115, s * 0.033, 0.006, 0.016, 0.016, BLACK); // eyes
    box(0.2, 0.135, s * 0.065, 0.045, 0.07, 0.022, SHADE, s * 10); // floppy ears
    box(0.1, -0.1, s * 0.05, 0.045, 0.09, 0.045, WHITE); // front legs
    box(-0.1, -0.1, s * 0.05, 0.05, 0.09, 0.05, WHITE); // back legs
  }
  box(-0.17, 0.08, 0, 0.07, 0.035, 0.035, WHITE, 55); // tail, curled up
}
