import RAPIER from '@dimforge/rapier3d-compat';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { GROUP } from '../physics/collision';

/*
 * What bullets hit on a person (a soldier, a civilian, another player on
 * foot): a capsule for the body, from the feet to the shoulders and about as
 * wide as them, and a ball for the head and helmet that follows the head
 * wherever the pose puts it (leaning into the rifle, looking down at a phone,
 * kneeling behind cover). A round is a headshot exactly when it hits the
 * ball, so what you see is what counts.
 */

/** Body capsule: radius and half-height of its straight part (m); it runs from the ground to the shoulders. */
const BODY_R = 0.23;
const BODY_HALF = 0.56;
const BODY_Y = BODY_HALF + BODY_R - 0.02;
/** Head ball: radius, and its middle in the head part's own frame (above the neck, taking in the helmet). */
const HEAD_R = 0.16;
const HEAD_AT = new Vector3(0, 0.15, -0.005);
/**
 * Far off, a head is only a few pixels across even through a scope, so the
 * ball grows a little with distance from your camera: from 60 m it widens,
 * up to half as big again by about 250 m. Up close it's the head exactly.
 */
const GROW_FROM = 60;
const GROW_OVER = 380;
const GROW_MAX = 0.5;

const at = new Vector3();
const inv = new Quaternion();

export class HitBox {
  /** Where the local camera is (set each frame): heads further from it are a little easier to hit. */
  static readonly viewer = new Vector3();

  readonly body: RAPIER.RigidBody;
  private readonly torso: RAPIER.Collider;
  private readonly head: RAPIER.Collider;
  private headR = HEAD_R;
  private headScale = 1;

  constructor(world: RAPIER.World) {
    this.body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -100, 0));
    this.torso = world.createCollider(RAPIER.ColliderDesc.capsule(BODY_HALF, BODY_R).setTranslation(0, BODY_Y, 0).setCollisionGroups(GROUP.soldier), this.body);
    this.head = world.createCollider(RAPIER.ColliderDesc.ball(HEAD_R).setTranslation(0, 1.75, 0).setCollisionGroups(GROUP.soldier), this.body);
  }

  /** The body's collider handle (the one other code knows the person by). */
  get handle(): number {
    return this.torso.handle;
  }

  get headHandle(): number {
    return this.head.handle;
  }

  /** Is `handle` one of this person's? */
  owns(handle: number): boolean {
    return handle === this.torso.handle || handle === this.head.handle;
  }

  /** Did a round with this collider handle hit the head? */
  isHead(handle: number): boolean {
    return handle === this.head.handle;
  }

  /** Size the body capsule for a bigger or smaller frame (1, 1 is normal). */
  shape(height: number, width: number, head = 1): void {
    this.headScale = head;
    this.headR = HEAD_R * head;
    this.head.setRadius(this.headR);
    this.torso.setHalfHeight(BODY_HALF * height);
    this.torso.setRadius(BODY_R * width);
    this.torso.setTranslationWrtParent({ x: 0, y: (BODY_HALF * height + BODY_R * width - 0.02), z: 0 });
  }

  setEnabled(on: boolean): void {
    this.torso.setEnabled(on);
    this.head.setEnabled(on);
  }

  /**
   * Put it where the person is this frame: feet at `feet`, turned by `turn`,
   * with the head ball on the posed head (`head`: the head part's world matrix).
   */
  place(feet: Vector3, turn: Quaternion, head: Matrix4): void {
    this.body.setNextKinematicTranslation(feet);
    this.body.setNextKinematicRotation(turn);
    at.copy(HEAD_AT).applyMatrix4(head).sub(feet).applyQuaternion(inv.copy(turn).invert());
    this.head.setTranslationWrtParent(at);
    const far = at.applyQuaternion(turn).add(feet).distanceTo(HitBox.viewer);
    const r = HEAD_R * this.headScale * (1 + Math.min(GROW_MAX, Math.max(0, (far - GROW_FROM) / GROW_OVER)));
    if (Math.abs(r - this.headR) > 0.004) {
      this.headR = r;
      this.head.setRadius(r);
    }
  }
}
